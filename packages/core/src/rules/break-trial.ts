/**
 * C4 · 大境界亲自过关试炼纯规则（大改版 §3.3）。
 *
 * 参数口径：
 * - 需 3 点进展（needProgress = 3），累积 2 次失稳则败（maxInstability = 2），最多 3 步。
 * - 每步揭示平稳（steady）或凶险（peril）：
 *   · `push`（求进）：+2 进展；若凶险则 +1 失稳。
 *   · `steady`（稳行）：+1 进展；消耗 1 项准备并屏蔽本步风险。
 *   · `retreat`（收功）：主动撤出，保留 90% 修为。
 * - 抵消（温养 `warmth` 或照应 `favor`，择一）可抵消 1 次失稳。
 * - 结算顺序严格遵循：**先算抵消 → 再判失败 → 最后判过关**。同一步越过两条界线仍算失败。
 */

export type BreakTrialRisk = 'steady' | 'peril';
export type BreakTrialAction = 'push' | 'steady' | 'retreat';
export type BreakTrialStatus = 'ongoing' | 'success' | 'fail' | 'retreat';

export interface BreakTrialState {
  risks: BreakTrialRisk[];
  step: number;
  progress: number;
  needProgress: number;
  instability: number;
  maxInstability: number;
  prepCount: number;
  /** 温养或受托护法，本关至多择一抵消 1 次失稳。 */
  mitigationLeft: number;
  status: BreakTrialStatus;
  keepXiuweiRatio: number;
  history: Array<{ step: number; risk: BreakTrialRisk; action: BreakTrialAction; note: string }>;
}

export function createBreakTrial(input: {
  risks: BreakTrialRisk[];
  prepCount?: number;
  hasWarmthOrFavor?: boolean;
}): BreakTrialState {
  const risks = input.risks.slice(0, 3);
  return {
    risks: risks.length ? risks : ['steady', 'peril', 'steady'],
    step: 0,
    progress: 0,
    needProgress: 3,
    instability: 0,
    maxInstability: 2,
    prepCount: Math.max(0, Math.trunc(input.prepCount ?? 0)),
    mitigationLeft: input.hasWarmthOrFavor ? 1 : 0,
    status: 'ongoing',
    keepXiuweiRatio: 1,
    history: [],
  };
}

export function stepBreakTrial(
  current: BreakTrialState,
  action: BreakTrialAction,
): BreakTrialState {
  if (current.status !== 'ongoing') return current;
  const risk = current.risks[current.step] ?? 'steady';
  const next: BreakTrialState = {
    ...current,
    step: current.step + 1,
    history: [...current.history],
  };

  if (action === 'retreat') {
    next.status = 'retreat';
    next.keepXiuweiRatio = 0.9;
    next.history.push({ step: next.step, risk, action, note: '主动收功，保留九成修为' });
    return next;
  }

  let rawInstabilityAdd = 0;
  if (action === 'push') {
    next.progress += 2;
    if (risk === 'peril') rawInstabilityAdd = 1;
  } else {
    // 稳行须有准备；无准备时按无效稳行退回，不推进步骤。
    if (next.prepCount < 1) return current;
    next.prepCount -= 1;
    next.progress += 1;
  }

  // 1. 先算抵消
  if (rawInstabilityAdd > 0 && next.mitigationLeft > 0) {
    next.mitigationLeft -= 1;
    rawInstabilityAdd = 0;
    next.history.push({
      step: next.step,
      risk,
      action,
      note: '温养/护法抵消了本次失稳',
    });
  } else {
    next.instability += rawInstabilityAdd;
    next.history.push({
      step: next.step,
      risk,
      action,
      note:
        action === 'push'
          ? rawInstabilityAdd > 0
            ? '凶险求进：进展 +2，失稳 +1'
            : '平稳求进：进展 +2'
          : '稳行护持：消耗 1 项准备，进展 +1',
    });
  }

  // 2. 再判失败（同一步同时越过进展与失稳线仍算失败）
  if (next.instability >= next.maxInstability) {
    next.status = 'fail';
    return next;
  }

  // 3. 最后判过关
  if (next.progress >= next.needProgress) {
    next.status = 'success';
    return next;
  }

  // 三步未达标按收功结算
  if (next.step >= next.risks.length) {
    next.status = 'retreat';
    next.keepXiuweiRatio = 0.9;
  }
  return next;
}
