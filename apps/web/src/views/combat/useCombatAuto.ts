/**
 * 自动斗法运行时（单实例，随 useCombatModel 创建一次）。
 *
 * - 规划全部来自纯函数 `planAutoStep()` 与 core `combatPolicyView()`；这里只负责计时器、单条派发与停机。
 * - 任何时刻至多一个未提交定时器；暂停/隐藏/卸载/换档都会先取消它；已受理的单条命令同步结完。
 * - 不落盘任何“自动继续”标记：读档/刷新/换快照后不会续跑。
 */
import { computed, onScopeDispose, reactive, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { combatPolicyView, type CombatPolicyId, type CombatPolicyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { MAX_COMMAND_HISTORY } from '../../stores/local-save';
import {
  AUTO_AUTH_TIMEOUT_MS,
  AUTO_MAX_STEPS,
  autoEngaged,
  autoStepDelayMs,
  autoStopPolicyText,
  makeAutoState,
  planAutoStep,
  policyName,
  type AutoCommand,
  type AutoMode,
  type AutoSpeed,
  type AutoState,
} from './auto-scheduler';

export interface CombatAutoActionLike {
  id: string;
  sub: string;
  arg?: unknown;
  label: string;
}

export function useCombatAuto(opts: { focusRail?: () => void } = {}) {
  const game = useGame();
  const state = reactive<AutoState>(makeAutoState());

  const view = computed<CombatPolicyView | null>(() => {
    const s = game.state;
    if (!s) return null;
    return combatPolicyView(s, CONTENT as unknown as Record<string, unknown>, {
      policy: state.policy,
    });
  });

  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { command: AutoCommand; label: string } | null = null;
  let issuing = false;

  const nowMs = () => Date.now();

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function sigOf(v: CombatPolicyView | null): string {
    if (!v) return '';
    return [
      v.active,
      v.ended,
      v.phase,
      v.clock,
      v.playerNextAt,
      v.foeNextAt ?? '',
      v.hp.cur,
      v.mp.cur,
      v.foeHp.cur,
      v.guard.active,
      v.currentIntent ? `${v.currentIntent.id}@${v.currentIntent.at}` : '',
      v.intents.map((i) => `${i.id}@${i.at}`).join(','),
    ].join('|');
  }

  function settle(code: string, reason: string, finished = false): void {
    clearTimer();
    pending = null;
    state.phase = finished ? 'finished' : 'stopped';
    state.code = code;
    state.reason = reason;
    state.mode = 'manual';
    state.preview = null;
    state.nextAction = '';
    if (finished) state.baselineTurnKey = null;
  }

  function revoke(code: string, reason: string, finished = false): void {
    settle(code, reason, finished);
  }

  /** 派发前统一检查：保存失败/挂起、历史截断/上限。返回 false 表示已停机。 */
  function preDispatchOk(): boolean {
    if (game.saving === 'error') {
      settle('save-failed', `保存失败：${game.error || '本机纸卷未落墨'}；自动停止，不补发`);
      return false;
    }
    if (!game.historyComplete) {
      settle('history-truncated', '复盘历史已截断，自动停止，保留当前进度由你接手');
      return false;
    }
    if (game.commands.length >= MAX_COMMAND_HISTORY) {
      settle(
        'history-full',
        `命令记录已达 ${MAX_COMMAND_HISTORY} 条上限，再发会截断复盘历史；自动停止`,
      );
      return false;
    }
    if (game.saving === 'unsaved') {
      // 尚未落墨：先同步落墨；落墨失败就绝不自动推进。
      const ok = game.saveLocal();
      if (!ok) {
        settle('save-failed', `存档尚未落墨：${game.error || '本机保存失败'}；自动停止`);
        return false;
      }
    }
    return true;
  }

  function dispatchCommand(command: AutoCommand): boolean {
    issuing = true;
    try {
      if (command.kind === 'action') {
        const payload: Record<string, unknown> = { sub: command.sub };
        if (command.arg !== null) payload.arg = command.arg;
        return game.dispatch('combat-action', payload);
      }
      return game.dispatch('combat-wait');
    } finally {
      issuing = false;
    }
  }

  function pause(
    code = 'user',
    reason = '已暂停：未提交的下一步已取消，暂停期间不会自动发令；可继续、单步或接管',
  ): void {
    if (state.phase !== 'running' && state.phase !== 'waiting') return;
    clearTimer();
    state.phase = 'paused';
    state.code = code;
    state.reason = reason;
    if (state.nextAction) state.nextAction = `（已暂停，待继续）${state.nextAction}`;
  }

  function resume(): void {
    if (state.phase !== 'paused' || state.mode === 'manual' || state.preview) return;
    if (game.phase !== 'combat' || !view.value?.active) {
      settle('ended', '战斗已结束，自动停止', true);
      return;
    }
    if (state.authAt !== null && nowMs() - state.authAt > AUTO_AUTH_TIMEOUT_MS) {
      settle('timeout', '本次自动授权已超时，自动停止');
      return;
    }
    state.phase = 'running';
    state.code = '';
    state.reason =
      state.mode === 'full'
        ? '继续全自动（同一场战斗、同一次授权）'
        : '继续半自动（关键选择仍会交还给你）';
    pump();
  }

  function togglePause(): void {
    if (state.phase === 'running' || state.phase === 'waiting') pause();
    else if (state.phase === 'paused') resume();
  }

  /** 以“若此刻可规划”的视角重算一步：暂停/等待定时器（waiting）期间也复用同一套检查。 */
  function planNow(v: CombatPolicyView | null) {
    if (!v) return null;
    return planAutoStep({ ...state, phase: 'running' }, v, { now: nowMs() });
  }

  function fire(): void {
    timer = null;
    if (state.phase !== 'waiting' || !pending) return;
    if (game.phase !== 'combat') {
      settle('ended', '战斗已结束，自动停止；不延续到下一场', true);
      return;
    }
    const v = view.value;
    if (!v || !v.active || v.phase === 'settle') {
      settle('ended', '战斗已结束或正在结算，自动停止；不延续到下一场', true);
      return;
    }
    const { command, label } = pending;
    // 每步重算：定时器等待期间局面可能已变（手点、读档、外部存档、状态被别处推进）。
    // 只有“此刻重新规划仍是同一条命令”才提交；否则立即停，绝不补发旧计划。
    const freshPlan = planNow(v);
    if (!freshPlan) {
      settle('no-state', '当前没有可读的战局快照，自动停止');
      return;
    }
    if (freshPlan.type === 'handover') {
      settle(freshPlan.code, freshPlan.reason);
      opts.focusRail?.();
      return;
    }
    if (freshPlan.type === 'stop') {
      settle(freshPlan.code, freshPlan.reason, freshPlan.finished === true);
      return;
    }
    if (freshPlan.type !== 'dispatch') {
      settle('stale-plan', '局面已变，自动停止，不补发（下一步请手动选择）');
      return;
    }
    if (
      freshPlan.command.kind !== command.kind ||
      freshPlan.command.sub !== command.sub ||
      String(freshPlan.command.arg ?? '') !== String(command.arg ?? '')
    ) {
      // 包括：计划是“自动等待”，但现在已经轮到你出手（主动等待只能由玩家决定）。
      settle(
        'stale-plan',
        '局势已变，原计划（出招/等待）已不再适用；自动停止，不代你主动等待，也不补发',
      );
      return;
    }
    if (command.kind === 'action') {
      const fresh = v.actions.find(
        (item) => item.sub === command.sub && String(item.arg ?? '') === String(command.arg ?? ''),
      );
      if (!fresh || !fresh.legal || !fresh.allowed) {
        settle('stale-plan', '计划中的招式此刻已不合法或越出策略边界，自动停止，不盲发');
        return;
      }
    }
    if (!preDispatchOk()) return;
    const beforeSig = sigOf(v);
    const beforeNotice = game.notice;
    pending = null;
    const ok = dispatchCommand(command);
    if (!ok || game.error) {
      settle('dispatch-failed', `命令未被受理：${game.error || '内核拒绝'}；自动停止，不补发`);
      return;
    }
    state.steps += 1;
    state.lastAction = label;
    if (game.saving === 'error') {
      settle('save-failed', `保存失败：${game.error || '本机纸卷未落墨'}；自动停止`);
      return;
    }
    if (!game.historyComplete) {
      settle('history-truncated', '复盘历史已截断，自动停止，保留当前进度由你接手');
      return;
    }
    if (game.phase !== 'combat') {
      settle('ended', '战斗已结束，自动停止；不延续到下一场', true);
      return;
    }
    const afterSig = sigOf(view.value);
    const newNotice = game.notice && game.notice !== beforeNotice ? game.notice : '';
    if (afterSig === beforeSig) {
      // 首次无推进就停：dispatch 返回 true 只代表“没有抛错”，不代表命令被受理。
      settle(
        'no-progress',
        `本条命令没有带来有效推进${newNotice ? `（内核提示：${newNotice}）` : ''}；自动立即停止，不补发、不空转`,
      );
      return;
    }
    if (newNotice) {
      settle('notice', `内核提示：${newNotice}；自动停止，不把提示当作推进`);
      return;
    }
    if (state.steps >= state.maxSteps) {
      settle('step-limit', `已达单次授权上限 ${state.maxSteps} 条命令，自动停止`);
      return;
    }
    if (game.saving !== 'saved') {
      settle('save-failed', '存档未落墨，自动停止，不补发');
      return;
    }
    state.phase = 'running';
    state.nextAction = '';
    pump();
  }

  function pump(): void {
    if (state.phase !== 'running' || state.mode === 'manual') return;
    clearTimer();
    pending = null;
    if (typeof document !== 'undefined' && document.hidden) {
      pause('hidden', '页面在后台（隐藏）：自动不推进，回来后请手动继续');
      return;
    }
    const v = view.value;
    if (!v) {
      settle('no-state', '当前没有可读的战局快照，自动停止');
      return;
    }
    const plan = planNow(v);
    if (!plan) return;
    if (plan.type === 'none') {
      state.nextAction = '';
      return;
    }
    if (plan.type === 'dispatch') {
      pending = { command: plan.command, label: plan.label };
      state.nextAction = plan.label;
      state.phase = 'waiting';
      timer = setTimeout(fire, plan.delayMs);
      return;
    }
    if (plan.type === 'handover') {
      settle(plan.code, plan.reason);
      opts.focusRail?.();
      return;
    }
    settle(plan.code, plan.reason, plan.finished === true);
  }

  function arm(mode: 'semi' | 'full'): void {
    if (!state.policy) {
      state.code = 'no-policy';
      state.reason = '请先选择「稳守」或「抢攻」，再启动自动';
      return;
    }
    const v = view.value;
    if (!v || !v.active || game.phase !== 'combat' || v.phase === 'settle') {
      state.code = 'not-in-combat';
      state.reason = '当前不在可行动的战斗中，无法启动自动';
      return;
    }
    clearTimer();
    pending = null;
    issuing = false;
    state.mode = mode;
    state.phase = 'running';
    state.steps = 0;
    state.maxSteps = AUTO_MAX_STEPS;
    state.code = '';
    state.reason =
      mode === 'full'
        ? '全自动已授权：仅对本次战斗生效，最多 120 条命令；每步都重新检查后再发'
        : '半自动已启动：只代出招与恢复/敌方等待；遇到重击/打断/新代价/转段/血线就停下交还';
    state.authAt = nowMs();
    state.baselineTurnKey = v.turnKey;
    state.preview = null;
    state.lastAction = '';
    state.nextAction = '';
    pump();
  }

  function setMode(next: AutoMode): void {
    if (next === 'manual') {
      clearTimer();
      pending = null;
      state.mode = 'manual';
      state.preview = null;
      state.nextAction = '';
      if (state.phase !== 'finished') state.phase = 'idle';
      state.code = 'manual';
      state.reason = '手动模式：由你选择合法动作或主动等待';
      return;
    }
    if (state.mode === next && autoEngaged(state)) {
      // 已在运行/等待：不重复授权。暂停中（且无待确认预览）再点同一模式 = 继续本次授权。
      if (state.phase === 'paused' && !state.preview) resume();
      return;
    }
    if (!state.policy) {
      state.code = 'no-policy';
      state.reason = '请先选择「稳守」或「抢攻」，再启动自动';
      return;
    }
    arm(next);
  }

  function setPolicy(id: CombatPolicyId): void {
    if (state.policy === id) return;
    const wasActive = autoEngaged(state) || state.preview !== null;
    state.policy = id;
    if (wasActive) {
      revoke(
        'policy-changed',
        `已改用「${policyName(id)}」，本次自动授权已撤销；再点模式才会按新策略运行`,
      );
    } else if (state.code === 'no-policy') {
      state.code = '';
      state.reason = `已选「${policyName(id)}」：点「半自动」或「全自动」才会开始；手动仍由你出招`;
    }
  }

  function takeover(): void {
    revoke('takeover', '已接管：自动已停，接下来由你出手');
    opts.focusRail?.();
  }

  function setSpeed(speed: AutoSpeed): void {
    if (state.speed === speed) return;
    state.speed = speed;
    if (timer !== null && pending && state.phase === 'waiting') {
      // 只改播放等待：取消未提交的定时器并按新倍速重排同一条命令。
      clearTimer();
      timer = setTimeout(fire, autoStepDelayMs(speed, pending.command, view.value ?? undefined));
    }
  }

  /** 玩家在自动激活时点招：先暂停并预览；返回 true 表示已拦截（未直接出招）。 */
  function requestAction(action: CombatAutoActionLike): boolean {
    if (!autoEngaged(state)) return false;
    if (state.phase === 'running' || state.phase === 'waiting') {
      clearTimer();
      pending = null;
      state.phase = 'paused';
      state.code = 'preview';
      state.reason = '已暂停并预览：确认后才出招，自动不会与你抢招';
    } else {
      state.code = 'preview';
      state.reason = '预览确认中：确认后才出招，或继续原策';
    }
    state.preview = {
      actionId: action.id,
      sub: action.sub,
      arg: typeof action.arg === 'string' ? action.arg : null,
      label: action.label,
    };
    state.nextAction = '';
    return true;
  }

  function confirmPreview(): boolean {
    const p = state.preview;
    if (!p) return false;
    const v = view.value;
    if (!v || !v.active || game.phase !== 'combat') {
      revoke('ended', '战斗已结束，自动停止；不延续到下一场', true);
      return false;
    }
    const a = v.actions.find((item) => item.id === p.actionId);
    if (!a || !a.legal) {
      state.preview = null;
      revoke('preview-stale', '预览中的招式此刻已不合法，未出招；自动已停，由你重新选择');
      return false;
    }
    revoke('confirmed', '已确认出手：自动已停，接下来由你出手');
    const payload: Record<string, unknown> = { sub: a.sub };
    if (a.arg !== null && a.arg !== undefined) payload.arg = a.arg;
    const ok = game.dispatch('combat-action', payload);
    if (!ok) {
      state.code = 'dispatch-failed';
      state.reason = `命令未被受理：${game.error || '内核拒绝'}`;
    }
    return ok;
  }

  /** 取消预览并继续原策（同一场战斗、同一次授权、同一步数预算）。 */
  function resumeFromPreview(): void {
    if (!state.preview) return;
    state.preview = null;
    state.code = '';
    state.phase = 'paused';
    resume();
  }

  /** 取消预览但保持暂停（不撤销授权，可稍后继续或接管）。 */
  function cancelPreview(): void {
    if (!state.preview) return;
    state.preview = null;
    state.code = 'user';
    state.reason = '已收起预览：自动仍暂停，下一步未提交；可继续、单步或接管';
  }

  /** 单步：只发一条（动作或等待），发完仍保持暂停。 */
  function stepOnce(): void {
    if (state.mode === 'manual' || !state.policy || state.preview) return;
    if (state.phase !== 'running' && state.phase !== 'waiting' && state.phase !== 'paused') return;
    if (state.phase !== 'paused') {
      pause('step', '单步：已暂停自动，只发这一条');
    }
    if (game.saving === 'error' || !game.historyComplete) {
      preDispatchOk();
      return;
    }
    const v = view.value;
    if (!v || !v.active) {
      settle('ended', '战斗已结束，自动停止；不延续到下一场', true);
      return;
    }
    if (game.phase !== 'combat') {
      settle('ended', '已离开战斗，自动停止', true);
      return;
    }
    if (state.authAt !== null && nowMs() - state.authAt > AUTO_AUTH_TIMEOUT_MS) {
      settle('timeout', '本次自动授权已超时，自动停止');
      return;
    }
    const plan = planNow(v);
    if (!plan) return;
    if (plan.type === 'none') return;
    if (plan.type === 'handover') {
      settle(plan.code, plan.reason);
      opts.focusRail?.();
      return;
    }
    if (plan.type === 'stop') {
      settle(plan.code, plan.reason, plan.finished === true);
      return;
    }
    if (!preDispatchOk()) return;
    const beforeSig = sigOf(v);
    const beforeNotice = game.notice;
    const ok = dispatchCommand(plan.command);
    if (!ok || game.error) {
      settle('dispatch-failed', `命令未被受理：${game.error || '内核拒绝'}；自动停止，不补发`);
      return;
    }
    state.steps += 1;
    state.lastAction = plan.label;
    // dispatch 是同步写回：这里重新读 store 的最新 saving 状态（绕过 TS 对上方早退判断的窄化）。
    if ((game.saving as string) === 'error') {
      settle('save-failed', `保存失败：${game.error || '本机纸卷未落墨'}；自动停止`);
      return;
    }
    if (game.phase !== 'combat') {
      settle('ended', '战斗已结束，自动停止；不延续到下一场', true);
      return;
    }
    if (!game.historyComplete) {
      settle('history-truncated', '复盘历史已截断，自动停止，保留当前进度由你接手');
      return;
    }
    const afterSig = sigOf(view.value);
    const newNotice = game.notice && game.notice !== beforeNotice ? game.notice : '';
    if (afterSig === beforeSig) {
      settle(
        'no-progress',
        `单步命令没有带来有效推进${newNotice ? `（内核提示：${newNotice}）` : ''}；自动停止，不补发`,
      );
      return;
    }
    if (newNotice) {
      settle('notice', `内核提示：${newNotice}；自动停止，不把提示当作推进`);
      return;
    }
    if (state.steps >= state.maxSteps) {
      settle('step-limit', `已达单次授权上限 ${state.maxSteps} 条命令，自动停止`);
      return;
    }
    state.phase = 'paused';
    state.code = 'step';
    state.reason = `已单步 1 条：${plan.label}；自动仍暂停，继续/单步/接管由你决定`;
    state.nextAction = '';
    state.preview = null;
  }

  // —— 外部状态变化：换快照 / 离场 → 立即停，不补发、不续跑 ——
  watch(
    () => game.state,
    (next) => {
      if (issuing) return;
      if (next === null) {
        if (autoEngaged(state) || state.preview) revoke('no-state', '战局快照已清空，自动停止');
        return;
      }
      if (autoEngaged(state) || (state.phase === 'paused' && state.preview)) {
        revoke('snapshot-changed', '存档或战局快照已更换（读档/换档/云恢复），自动已停，不会续跑');
      }
    },
    { flush: 'sync' },
  );
  watch(
    () => game.phase,
    (p) => {
      if (p === 'combat' || issuing) return;
      if (autoEngaged(state) || state.preview) {
        revoke('ended', '已离开战斗，自动停止，不延续到下一场', true);
      }
    },
    { flush: 'sync' },
  );

  function onVisibility(): void {
    if (typeof document !== 'undefined' && document.hidden) {
      if (state.phase === 'running' || state.phase === 'waiting') {
        pause('hidden', '页面切到后台/锁屏：自动已暂停，回来后请手动继续');
      }
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  onScopeDispose(() => {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    clearTimer();
    pending = null;
    if (autoEngaged(state) || state.preview) {
      revoke('unmounted', '已卸载战斗页，自动停止');
    }
  });

  return {
    state,
    view,
    policyName,
    stopPolicyText: () => autoStopPolicyText(state),
    setMode,
    setPolicy,
    pause,
    resume,
    togglePause,
    stepOnce,
    takeover,
    setSpeed,
    requestAction,
    confirmPreview,
    resumeFromPreview,
    cancelPreview,
  };
}

export type CombatAuto = ReturnType<typeof useCombatAuto>;
