import { describe, expect, it } from 'vitest';
import { hashString, stableStringify } from '@wendao/core';
import fixture from '../fixtures/xian-early.json' with { type: 'json' };
import {
  createLegacySession,
  expandLegacyScript,
  runLegacyFixture,
  type LegacyFixture,
} from '../src/legacy.ts';

const goldenFixture = fixture as LegacyFixture;

function fingerprint(frames: ReturnType<typeof runLegacyFixture>['frames']): string {
  return hashString(
    stableStringify(
      frames.map(({ step, cmd, args, state, rngState, logTail }) => ({
        step,
        cmd,
        args,
        state,
        rngState,
        logTail,
      })),
    ),
  );
}

describe('P2a 旧引擎适配层', () => {
  it('夹具展开为固定的 200 帧', () => {
    expect(expandLegacyScript(goldenFixture.commands)).toHaveLength(200);
  });

  it('旧引擎双跑：逐帧状态、随机游标与日志完全一致', () => {
    const a = runLegacyFixture(goldenFixture);
    const b = runLegacyFixture(goldenFixture);
    expect(fingerprint(a.frames)).toBe(fingerprint(b.frames));
    expect(a.finalState).toEqual(b.finalState);
  });

  it('render 只走规则前缀，不进入会掷场景随机数的绘制段', () => {
    const session = createLegacySession({ phase: 'play', started: true });
    expect(session.elements.has('stage')).toBe(false);
    expect(session.elements.has('clock')).toBe(false);
  });

  it('固定 seed 的剧本确实覆盖练气小阶成功与筑基大境成功', () => {
    const result = runLegacyFixture(goldenFixture);
    expect(result.finalState.xRealm).toBe(2);
    expect(result.finalState.xStage).toBe(0);
    expect(result.frames.some((frame) => frame.cmd === 'do_quench')).toBe(true);
    expect(result.frames.some((frame) => frame.cmd === 'do_med')).toBe(true);
  });
});
