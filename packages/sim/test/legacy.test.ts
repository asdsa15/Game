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

  it('固定 seed 的合法剧本覆盖练气小阶成功与筑基大境成功', () => {
    const session = createLegacySession(goldenFixture.state, {
      isolateWorld: goldenFixture.isolateWorld,
    });
    session.game.setSeed(goldenFixture.seed);
    session.state.seed = goldenFixture.seed;
    let sawSmallBreak = false;
    let sawMajorBreak = false;
    for (let attempt = 0; attempt < 100 && Number(session.state.xRealm) < 2; attempt += 1) {
      session.run({ cmd: 'cultivate_to' });
      const realm = Number(session.state.xRealm);
      const stage = Number(session.state.xStage);
      session.run({ cmd: 'do_xbreak' });
      if (Number(session.state.xRealm) === realm && Number(session.state.xStage) > stage) {
        sawSmallBreak = true;
      }
      if (session.state.trib) {
        session.run({ cmd: 'do_tribGo' });
        if (Number(session.state.xRealm) > realm) sawMajorBreak = true;
      }
    }
    expect(sawSmallBreak).toBe(true);
    expect(sawMajorBreak).toBe(true);
    expect(Number(session.state.xRealm)).toBe(2);
    expect(Number(session.state.xStage)).toBe(0);

    const result = runLegacyFixture(goldenFixture);
    expect(result.frames.some((frame) => frame.cmd === 'do_quench')).toBe(true);
    expect(result.frames.some((frame) => frame.cmd === 'do_med')).toBe(true);
  });
});
