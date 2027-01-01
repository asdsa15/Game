import type { Command, CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { requirePlay } from '../commands/cultivate/shared.ts';
import { gameView } from '../state/view.ts';
import { arr, num, rec } from './base.ts';
import {
  createBreakTrial,
  stepBreakTrial,
  type BreakTrialAction,
  type BreakTrialState,
  type BreakTrialStatus,
} from './break-trial.ts';
import { isMajorXianBreak } from './break.ts';
import { requireXianBreakReady, resolveXianBreakTrial } from '../commands/cultivate/break.ts';
import { consumeSupplyFavorAtBreak, supplyFavorCards } from './supply-favor.ts';
import { advance, notice } from './world.ts';

/**
 * C4 · 新试炼切入真实破境（大改版 §3.3 / §9.2）。
 *
 * 与 `EscortPracticeCard` 同类的沙盒不同，这里走真实修为、真实照应与真实破境结算：
 *   · 风险序列按「种子 + 本境 + 第几次尝试」确定性固化，预览/读档/换页不重抽；
 *   · 准备档位（择地/备丹/护法）折成 prepCount，照应或丹药温养择一抵消 1 次失稳；
 *   · push / steady / retreat 由 `rules/break-trial.ts` 纯规则判定，成功/失败回
 *     `resolveXianBreak` 的真实晋升或真实失败结算，收功保留九成修为；
 *   · 状态落既有 `flags.breakTrial`，不改存档信封、`GameEvent` 与域 schema。
 */

export interface BreakTrialWorldRecord {
  realm: number;
  attempt: number;
  state: BreakTrialState;
  favorSlot: string;
  createdTurn: number;
}

export interface BreakTrialChoice {
  action: BreakTrialAction;
  label: string;
  hint: string;
  disabledReason?: string;
}

export interface BreakTrialWorldView {
  active: boolean;
  record: BreakTrialWorldRecord | null;
  statusLabel: string;
  summary: string;
  choices: BreakTrialChoice[];
}

function fnv1a(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 按种子/本境/尝试次序固化三条风险序列，同一种子下读档与预览不重抽。 */
export function breakTrialRisks(
  seed: string,
  realm: number,
  attempt: number,
): ('steady' | 'peril')[] {
  const patterns: ReadonlyArray<ReadonlyArray<'steady' | 'peril'>> = [
    ['peril', 'peril', 'steady'],
    ['steady', 'peril', 'peril'],
    ['peril', 'steady', 'peril'],
  ];
  return [
    ...(patterns[fnv1a(`${seed}:${realm}:${attempt}`) % patterns.length] ?? patterns[0] ?? []),
  ];
}

export function breakTrialRecordOf(view: Record<string, unknown>): BreakTrialWorldRecord | null {
  const raw = rec(view.flags).breakTrial;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = rec(raw);
  const state = rec(row.state);
  if (!Array.isArray(state.risks) || !Array.isArray(state.history)) return null;
  const clean: BreakTrialState = {
    risks: arr(state.risks).map((item) => (item === 'peril' ? 'peril' : 'steady')),
    step: num(state.step),
    progress: num(state.progress),
    needProgress: num(state.needProgress, 3),
    instability: num(state.instability),
    maxInstability: num(state.maxInstability, 2),
    prepCount: num(state.prepCount),
    mitigationLeft: num(state.mitigationLeft),
    status: String(state.status ?? 'ongoing') as BreakTrialStatus,
    keepXiuweiRatio: num(state.keepXiuweiRatio, 1),
    history: arr(state.history).map((item) => {
      const h = rec(item);
      return {
        step: num(h.step),
        risk: h.risk === 'peril' ? 'peril' : 'steady',
        action: String(h.action ?? 'push') as BreakTrialAction,
        note: String(h.note ?? ''),
      };
    }),
  };
  return {
    realm: num(row.realm),
    attempt: num(row.attempt),
    state: clean,
    favorSlot: String(row.favorSlot ?? ''),
    createdTurn: num(row.createdTurn),
  };
}

function writeRecord(view: Record<string, unknown>, record: BreakTrialWorldRecord | null): void {
  const flags = rec(view.flags);
  if (record) flags.breakTrial = record;
  else delete flags.breakTrial;
  view.flags = flags;
}

/** 破境面板只读视图：当前试炼的进展、风险与三项决定。 */
export function breakTrialWorldView(view: Record<string, unknown>): BreakTrialWorldView {
  const record = breakTrialRecordOf(view);
  if (!record || record.state.status !== 'ongoing') {
    return { active: false, record: null, statusLabel: '', summary: '', choices: [] };
  }
  const s = record.state;
  const risk = s.risks[s.step] ?? 'steady';
  const statusLabel = `试炼 · 第 ${s.step + 1}/${s.risks.length} 关 · 进展 ${s.progress}/${s.needProgress} · 失稳 ${s.instability}/${s.maxInstability}`;
  const summary = `本关第 ${record.attempt} 次尝试；下一步${risk === 'peril' ? '凶险' : '平稳'}。准备 ${s.prepCount} 项 · 抵消 ${s.mitigationLeft} 次 · 照应${record.favorSlot ? '已用来挡一次失稳' : '未用'}。`;
  const choices: BreakTrialChoice[] = [
    {
      action: 'push',
      label: '求进',
      hint: risk === 'peril' ? '进展 +2，凶险下失稳 +1' : '进展 +2，平稳无损',
    },
    {
      action: 'steady',
      label: '稳行',
      hint: '消耗 1 项准备，进展 +1，屏蔽本步风险',
      ...(s.prepCount < 1 ? { disabledReason: '无准备可用稳行' } : {}),
    },
    {
      action: 'retreat',
      label: '收功',
      hint: '主动撤出试炼，保留九成修为',
    },
  ];
  return { active: true, record, statusLabel, summary, choices };
}

function trialLog(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'cult' });
}

/** 开始一次真实大境试炼：准备与照应先落账，风险序列一次固化。 */
export function startBreakTrialWorld(ctx: CmdCtx): boolean {
  const c = requirePlay(ctx);
  const view = gameView(ctx.s);
  if (!requireXianBreakReady(ctx, c, '破境')) return false;
  if (!isMajorXianBreak(ctx, c)) {
    notice(ctx, '新试炼只用于仙道大境破境');
    return false;
  }
  if (c.tribLock > 0) {
    notice(ctx, `天劫余威未散，还需 ${c.tribLock} 旬`);
    return false;
  }
  if (breakTrialRecordOf(view)) {
    notice(ctx, '这次试炼已在途中');
    return false;
  }
  const prep = rec(c.prep ?? {});
  const prepCount =
    (prep.place === 'cave' || prep.place === 'sect' ? 1 : 0) +
    (prep.pill ? 1 : 0) +
    (prep.guard || prep.favor ? 1 : 0);
  let favorSlot = '';
  let mitigation = false;
  if (typeof prep.favor === 'string' && prep.favor) {
    const used = consumeSupplyFavorAtBreak(ctx, prep.favor);
    if (used.ok) {
      favorSlot = used.buyer;
      mitigation = true;
      trialLog(ctx, `${used.buyerName}应下照应，可抵消一次失稳。`, 'good');
    } else if (used.reason) {
      notice(ctx, `照应未能用上：${used.reason}`);
    }
  } else {
    const card = supplyFavorCards(view, ctx.c).find((item) => item.canPrepare);
    if (card) {
      const used = consumeSupplyFavorAtBreak(ctx, card.slotId);
      if (used.ok) {
        favorSlot = used.buyer;
        mitigation = true;
        trialLog(ctx, `${used.buyerName}应下照应，可抵消一次失稳。`, 'good');
      }
    }
  }
  if (!mitigation && prep.pill) {
    const bag = rec(view.bag);
    const pillId = String(prep.pill);
    if (num(bag[pillId]) >= 1) {
      bag[pillId] = num(bag[pillId]) - 1;
      view.bag = bag;
      mitigation = true;
      trialLog(ctx, '备下丹药温养，可抵消一次失稳。', 'good');
    }
  }
  const flags = rec(view.flags);
  const attempt = num(flags.breakTrialAttempt) + 1;
  flags.breakTrialAttempt = attempt;
  const risks = breakTrialRisks(String(ctx.s.meta.seed ?? 'seed'), c.xRealm, attempt);
  writeRecord(view, {
    realm: c.xRealm,
    attempt,
    state: createBreakTrial({ risks, prepCount, hasWarmthOrFavor: mitigation }),
    favorSlot,
    createdTurn: ctx.s.meta.turn,
  });
  c.prep = null;
  trialLog(
    ctx,
    `入关试炼开启（第 ${attempt} 次）：风险已按本境与种子固化，共 ${risks.length} 关。`,
  );
  return true;
}

/** 推进一步试炼；终局回归真实破境晋升 / 失败结算，或按收功扣修为。 */
export function stepBreakTrialWorld(ctx: CmdCtx, action: BreakTrialAction): boolean {
  const c = requirePlay(ctx);
  const view = gameView(ctx.s);
  const record = breakTrialRecordOf(view);
  if (!record) {
    notice(ctx, '眼下没有在途的破境试炼');
    return false;
  }
  if (!['push', 'steady', 'retreat'].includes(action)) {
    notice(ctx, '未知试炼决定');
    return false;
  }
  const next = stepBreakTrial(record.state, action);
  if (next === record.state) {
    notice(ctx, '无准备可用稳行');
    return false;
  }
  const last = next.history[next.history.length - 1];
  if (last) trialLog(ctx, `试炼第 ${last.step} 关：${last.note}`);
  if (next.status === 'ongoing') {
    writeRecord(view, { ...record, state: next });
    return true;
  }
  writeRecord(view, null);
  if (next.status === 'success') {
    resolveXianBreakTrial(ctx, true);
  } else if (next.status === 'fail') {
    resolveXianBreakTrial(ctx, false);
  } else {
    c.xiuwei = Math.round(c.xiuwei * next.keepXiuweiRatio);
    trialLog(ctx, '收功退关：修为留九成，可再备战。', 'danger');
    advance(ctx, 1);
  }
  return true;
}

export const cmdStartBreakTrial: Command = (ctx) => {
  startBreakTrialWorld(ctx);
};

export const cmdStepBreakTrial: Command<{ action: BreakTrialAction }> = (ctx, args) => {
  if (!args?.action) throw new CoreError('COMMAND_PRECONDITION', '试炼决定缺失');
  stepBreakTrialWorld(ctx, args.action);
};
