import { describe, expect, it } from 'vitest';
import { classifyOutcome, enterYaolu, newGame, playCombat } from '../src/story-replay.ts';

// 固定种子、固定打法：无头、无时钟/随机源依赖。停手交还只由 core `combatPolicyHandover` 判定。
describe('停手交还 ≠ 战败（sim 分类口径）', () => {
  const start = enterYaolu(newGame('yaolu-01'));
  // 普攻优先 + 稳守：第 14 条命令时仍在我方战斗态触发策略停手交还（路线样本 G 的同一局 yaolu-01）。
  const stopped = playCombat(start, 'attack-first', { maxCommands: 120, stopOnHandover: 'steady' });
  const full = playCombat(start, 'attack-first', { maxCommands: 120 });

  it('策略停手时仍在我方战斗态，归为 handover（未分胜负），不是任何失败类别', () => {
    expect(stopped.stopReason).toBe('handover');
    expect(stopped.commands).toBe(14);
    expect(stopped.state.meta.phase).toBe('combat');
    expect(classifyOutcome(stopped.state, { handoverPolicy: 'steady' })).toBe('handover');
    // 不带交还语境时它仍是「战斗中」，绝不会被算成 dying / broken-injury。
    expect(classifyOutcome(stopped.state)).toBe('in-combat');
  });

  it('停手只是提前收手：同一局去掉停手后继续推演，仍可走到真实失败', () => {
    // 从停手局面接着打，与从头一次打完到达同一终局（停手未改动战局，也未结算）。
    const resumed = playCombat(stopped.state, 'attack-first', {
      maxCommands: 120 - stopped.commands,
    });
    expect(resumed.state).toEqual(full.state);
    expect(resumed.stopReason).toBe('left-combat');
    expect(full.state.meta.phase).toBe('dying');
    expect(classifyOutcome(full.state)).toBe('dying');
    // 真实失败不会被 handoverPolicy 误归为停手。
    expect(classifyOutcome(full.state, { handoverPolicy: 'steady' })).toBe('dying');
  });

  it('真实重伤断线仍归 broken-injury，不被当成停手', () => {
    const injured = playCombat(enterYaolu(newGame('yaolu-08')), 'attack-first', {
      maxCommands: 120,
    });
    expect(injured.stopReason).toBe('left-combat');
    expect(injured.state.meta.phase).toBe('play');
    expect(classifyOutcome(injured.state)).toBe('broken-injury');
    expect(classifyOutcome(injured.state, { handoverPolicy: 'steady' })).toBe('broken-injury');
  });

  it('停手判定只认仍可出手时的策略 stop；已结算/已结束的状态不传交还语境', () => {
    // 同局交还点：稳守给出 stop，换成手动/不传策略则视图不再停手 —— 说明停手来自策略而非战败。
    // 仅在测试里经 classifyOutcome 的同一入口观察状态，不另写规则。
    const handoverView = (policy: 'steady' | 'rush' | undefined) =>
      policy
        ? classifyOutcome(stopped.state, { handoverPolicy: policy })
        : classifyOutcome(stopped.state);
    expect(handoverView('steady')).toBe('handover');
    expect(handoverView('rush')).toBe(classifyOutcome(stopped.state));
  });
});
