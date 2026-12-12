import { describe, expect, it } from 'vitest';
import { combatClockView } from './clock-view';

describe('斗法双游标战术时钟', () => {
  it('以当前拍与前后的下一事件共同决定视野，两个游标都在 0–100 内', () => {
    const view = combatClockView({ clock: 10, playerNextAt: 12, foeNextAt: 20 });
    expect(view.span).toBe(30);
    expect(view.clockPct).toBeCloseTo((10 / 30) * 100);
    expect(view.playerPct).toBeCloseTo((12 / 30) * 100);
    expect(view.foePct).toBeCloseTo((20 / 30) * 100);
  });

  it('敌方无意图时不抛错，视野至少 20 拍', () => {
    const view = combatClockView({ clock: 2, playerNextAt: 1, foeNextAt: null });
    expect(view.span).toBe(22);
    expect(view.foePct).toBeCloseTo((2 / 22) * 100);
    expect(view.playerPct).toBeGreaterThanOrEqual(view.clockPct);
  });

  it('恶意/脏输入收敛到有限值', () => {
    const view = combatClockView({
      clock: Number.NaN,
      playerNextAt: Number.POSITIVE_INFINITY,
      foeNextAt: -5,
    });
    expect(Number.isFinite(view.span)).toBe(true);
    expect(view.clockPct).toBe(0);
    expect(view.foePct).toBe(0);
  });
});
