/**
 * 自动斗法调度器 —— 纯状态机部分（不碰 DOM / 计时器 / 全局对象）。
 *
 * 规则：
 * - 复用 core `combatPolicyView()` 的只读视图与 `decision`（合法动作、费用、不可用理由都来自 core）。
 * - 调度器一次只规划一条命令；`combat-action` / `combat-wait` 各算一条，步数上限 120。
 * - 真正发命令与定时器在 `useCombatAuto` 里；这里只回答“下一步该做什么 / 何时停”。
 */
import {
  COMBAT_POLICIES,
  combatPolicyHandover,
  combatSemiKeyMoments,
  type CombatPolicyId,
  type CombatPolicyView,
} from '@wendao/core';

export type AutoMode = 'manual' | 'semi' | 'full';
export type AutoSpeed = 1 | 2 | 4;
export type AutoPhase = 'idle' | 'running' | 'waiting' | 'paused' | 'stopped' | 'finished';

export interface AutoCommand {
  kind: 'action' | 'wait';
  sub: string | null;
  arg: string | null;
}

export interface AutoPreview {
  actionId: string;
  sub: string;
  arg: string | null;
  label: string;
}

export interface AutoState {
  mode: AutoMode;
  policy: CombatPolicyId | null;
  phase: AutoPhase;
  speed: AutoSpeed;
  /** 本次授权已发出的命令条数（等待也算一条）。 */
  steps: number;
  maxSteps: number;
  /** 机器可读的暂停/停机原因。 */
  code: string;
  /** 给人看的当前状态/原因。 */
  reason: string;
  /** 当前授权开始时的转段键；半自动在转段时交还。 */
  baselineTurnKey: string | null;
  /** 授权时刻（墙钟 ms），用于超时停机。 */
  authAt: number | null;
  /** 只有自动运行/暂停时才可能非空：用户点招后的待确认预览。 */
  preview: AutoPreview | null;
  /** 已发出的最后一条命令描述。 */
  lastAction: string;
  /** 即将发出（或下一步）的命令描述；用于“下一步”。 */
  nextAction: string;
}

export const AUTO_MAX_STEPS = 120;
/** 单次授权的墙钟上限（6 分钟）。 */
export const AUTO_AUTH_TIMEOUT_MS = 6 * 60 * 1000;
/** 1x 下的步间等待（毫秒）；倍速只缩放这个播放等待，不碰规则与随机。 */
export const AUTO_DELAY_ACTION_MS = 620;
export const AUTO_DELAY_WAIT_MS = 460;

export function makeAutoState(): AutoState {
  return {
    mode: 'manual',
    policy: null,
    phase: 'idle',
    speed: 1,
    steps: 0,
    maxSteps: AUTO_MAX_STEPS,
    code: '',
    reason: '',
    baselineTurnKey: null,
    authAt: null,
    preview: null,
    lastAction: '',
    nextAction: '',
  };
}

export function autoStepDelayMs(
  speed: AutoSpeed,
  command: AutoCommand,
  view?: CombatPolicyView,
): number {
  const base = command.kind === 'action' ? AUTO_DELAY_ACTION_MS : AUTO_DELAY_WAIT_MS;
  // 敌方行动那一拍留一点“看清落点”的余量，仍随倍速缩放。
  const slack = command.kind === 'wait' && view?.phase === 'enemy' ? 120 : 0;
  return Math.max(40, Math.round((base + slack) / Math.max(1, speed)));
}

export function policyName(id: CombatPolicyId | null): string {
  return id ? COMBAT_POLICIES[id].name : '未选策略';
}

/** 当前是否处于“已授权、自动仍可能推进”的状态（运行中或等待定时器）。 */
export function autoArmed(state: AutoState): boolean {
  return state.mode !== 'manual' && (state.phase === 'running' || state.phase === 'waiting');
}

/** 自动处于激活态（含暂停待继续 / 预览中）；此时玩家点招必须先暂停并预览。 */
export function autoEngaged(state: AutoState): boolean {
  return (
    state.mode !== 'manual' &&
    (state.phase === 'running' || state.phase === 'waiting' || state.phase === 'paused')
  );
}

/** 停手后给玩家的下一步引导：只在「自动已停手、仍在我方战斗态、未结算」时出现。 */
export interface HandoverGuide {
  title: string;
  reason: string;
  /** 此刻真实可用的入口；不保证点了同一策略再自动一定继续出招。 */
  options: string[];
}

/**
 * 停手 = 待玩家决定，胜负未分，不是战败。
 *
 * 判定：自动以「停手交还」结束（全自动的策略停手 → core `combatPolicyHandover`；
 * 半自动关键时点交还 → `handover:` 码），且当前视图仍在我方战斗态（active、未结束、未结算）。
 * 胜出/败退/离战、超时/步数上限、读档/保存失败等停机原因不进入本引导。
 */
export function handoverGuide(
  view: CombatPolicyView | null,
  state: AutoState,
): HandoverGuide | null {
  if (!view || state.phase !== 'stopped') return null;
  if (!view.active || view.ended || view.phase === 'settle') return null;
  const stopping = combatPolicyHandover(view);
  const isHandover = state.code.startsWith('handover:') || stopping !== null;
  if (!isHandover) return null;
  const options: string[] = [];
  const legalCount = view.actions.filter((item) => item.legal).length;
  if (legalCount > 0) {
    options.push(`亲自出手：在行动栏里选一招此刻仍合法的招式（${legalCount} 个可选）`);
  }
  options.push('主动等待：让过这一拍，把先手交给敌方（行动栏「等待」）');
  options.push(
    '换策略改走另一套边界，再点「半自动」/「全自动」重新授权（同一战局、同一策略会再次停手）',
  );
  if (view.practice) options.push('退出演武：离开这场无损试跑');
  return {
    title: '已停手 · 胜负未分，等你决定',
    reason:
      state.reason ||
      (stopping ? stopping.reason : view.decision.kind === 'stop' ? view.decision.reason : ''),
    options,
  };
}

export type AutoPlan =
  | { type: 'none' }
  | { type: 'dispatch'; command: AutoCommand; delayMs: number; label: string }
  | { type: 'handover'; code: string; reason: string }
  | { type: 'stop'; code: string; reason: string; finished?: boolean };

export interface AutoPlanEnv {
  /** 墙钟毫秒。 */
  now: number;
}

/**
 * 规划下一步。纯函数：不改入参、不读时间、不耗随机。
 * 只有在 `phase === 'running'`（无挂起定时器、允许规划）时才可能返回 dispatch。
 */
export function planAutoStep(state: AutoState, view: CombatPolicyView, env: AutoPlanEnv): AutoPlan {
  if (state.mode === 'manual' || state.policy === null) return { type: 'none' };
  // 只有 `running`（已授权、未暂停、无挂起定时器）才允许规划。
  // paused / waiting / stopped / finished / idle 一律 none：暂停绝不派活，已排定时器由 composable 取消。
  if (state.phase !== 'running') return { type: 'none' };

  if (!view.active || view.ended) {
    return {
      type: 'stop',
      code: 'ended',
      reason: '战斗已结束，自动停止；不延续到下一场',
      finished: true,
    };
  }
  if (view.phase === 'settle') {
    return {
      type: 'stop',
      code: 'ended',
      reason: '战斗结算中，自动停止；不延续到下一场',
      finished: true,
    };
  }
  if (state.steps >= state.maxSteps) {
    return {
      type: 'stop',
      code: 'step-limit',
      reason: `已达单次授权上限 ${state.maxSteps} 条命令，自动停止`,
    };
  }
  if (state.authAt !== null && env.now - state.authAt > AUTO_AUTH_TIMEOUT_MS) {
    return { type: 'stop', code: 'timeout', reason: '本次自动授权已超时，自动停止' };
  }

  const def = COMBAT_POLICIES[state.policy];
  const d = view.decision;

  if (state.mode === 'semi') {
    const moments = combatSemiKeyMoments(view, state.baselineTurnKey);
    // 停止条件优先于“代你出招”：策略说该停（血线/重击/无招）就交还。
    if (d.kind === 'stop') {
      return {
        type: 'handover',
        code: `handover:${d.code}`,
        reason: `${d.reason}（半自动在此交还，关键选择不由自动代做）`,
      };
    }
    if (moments.length > 0 && view.canAct) {
      const first = moments[0];
      return {
        type: 'handover',
        code: `handover:${first.kind}`,
        reason: `${first.reason}（半自动在此停下，最后一步由你决定）`,
      };
    }
  }

  if (d.kind === 'stop') {
    return { type: 'stop', code: d.code, reason: d.reason };
  }
  if (d.kind === 'wait') {
    const command: AutoCommand = { kind: 'wait', sub: null, arg: null };
    return {
      type: 'dispatch',
      command,
      delayMs: autoStepDelayMs(state.speed, command, view),
      label:
        d.waitKind === 'recovery'
          ? `代你等待恢复 → 第 ${view.playerNextAt} 拍可再出手`
          : `代你等待敌方行动 → 第 ${view.foeNextAt ?? view.clock} 拍结算后再看`,
    };
  }
  if (d.kind === 'action') {
    const action = view.actions.find((item) => item.id === d.actionId);
    if (!action || !action.allowed) {
      return {
        type: 'stop',
        code: 'action-unavailable',
        reason: '计划中的招式在当前时刻已不合法，自动停止，不盲发',
      };
    }
    const command: AutoCommand = {
      kind: 'action',
      sub: d.sub,
      arg: d.arg === null || d.arg === undefined ? null : String(d.arg),
    };
    const cost = d.mpCost > 0 ? `，耗灵 ${d.mpCost}（余 ${action.mpAfter}）` : '，不耗灵力';
    return {
      type: 'dispatch',
      command,
      delayMs: autoStepDelayMs(state.speed, command, view),
      label: `${def.name}：出招「${action.label}」${cost}，${action.endsAt} 拍落点，${action.nextInputAt} 拍可再出手`,
    };
  }
  return { type: 'none' };
}

/** 文案：下一次停机/暂停会是什么（展示在“何时停”）。 */
export function autoStopPolicyText(state: AutoState): string {
  if (!state.policy) return '先选「稳守」或「抢攻」才会开始';
  const def = COMBAT_POLICIES[state.policy];
  const minutes = Math.round(AUTO_AUTH_TIMEOUT_MS / 60_000);
  if (state.policy === 'steady') {
    return `何时停：气血低于 ${Math.round(def.stopHpPct * 100)}%、没有合法且合乎边界的招式、达到 ${state.maxSteps} 条上限、超过 ${minutes} 分钟、切后台/卸载/换档，或你点暂停/接管`;
  }
  return `何时停：气血低于 ${Math.round(def.stopHpPct * 100)}%、重击将至且气血不足 ${Math.round(def.lowHpDefensive * 100)}%、没有合法且合乎边界的招式、达到 ${state.maxSteps} 条上限、超过 ${minutes} 分钟、切后台/卸载/换档，或你点暂停/接管`;
}

/** 策略摘要（战前小卡 / 选择器上的边界说明）。 */
export function policyCardLines(id: CombatPolicyId): string[] {
  const def = COMBAT_POLICIES[id];
  if (id === 'steady') {
    return [
      `灵力保留：不低于 ${def.reserveMp}（低于就只普攻/防御/调息，不再用耗灵招式）`,
      '不用丹药、符箓、神通、香火、人情，不逃、不议和、不弃货、不交付、不突破',
      `气血低于 ${Math.round(def.stopHpPct * 100)}% 立即停手交还；六成以下偏守`,
      '重击将至先防御；守势已在身时，只趁势出能在重击前收招的招',
    ];
  }
  return [
    `抢攻：同档优先威力系数高、收招快的合法招式；不用丹药、符箓、神通、香火、人情，不逃/不议和/不弃货/不交付/不突破`,
    `气血低于 ${Math.round(def.stopHpPct * 100)}% 停手；重击将至且气血不足 ${Math.round(def.lowHpDefensive * 100)}% 时只守不赌命`,
    '能在敌方行动前收招才出招；收不了招的这一拍才留守势，不提前透支',
  ];
}
