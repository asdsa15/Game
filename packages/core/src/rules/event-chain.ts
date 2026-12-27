import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { storyRulesInfo } from '../state/story-ledger.ts';
import { log, n, rec, set, table, v, vn } from './base.ts';
import {
  recordStoryChoice,
  storyChoiceAlreadySettled,
  storyFollowUpRuleOf,
  storyLedgerRefusal,
} from './story-ledger.ts';

/**
 * 多幕事件链（Feat-5B · 方向五）。
 *
 * 链状态只存 `meta.flags.eventChain`（当前幕）与 `meta.flags.eventChainDone`（已了结），
 * 不新增域键、不改存档契约。每一步的文案、花费、敌人与抉择全部来自 `EVENT_CHAINS`，
 * 内核只负责推进与结算，因此加新链只加内容行。
 */

export interface ChainChoice {
  id: string;
  label: string;
  hint?: string;
  merit?: number;
  stones?: number;
  karma?: number;
  insightXp?: number;
}

export interface ChainStep {
  id: number;
  title: string;
  text: string;
  action: string;
  hint?: string;
  /** 写入纪事的一幕旁白；缺省时回落 hint / text。 */
  logText?: string;
  cost?: { stones?: number };
  foe?: { name: string; power: number; hp: number; rank: number };
  choices?: ChainChoice[];
}

export interface EventChainRow {
  id: string;
  title: string;
  intro: string;
  steps: ChainStep[];
  doneText: string;
  winText?: string;
  loseText?: string;
  abandonText?: string;
  /** C1：收束选项的结构化后果（键为 choiceId）；缺省表示只记选择事实，不产生承诺。 */
  followUps?: Record<string, unknown>;
}

export interface EventChainView {
  id: string;
  title: string;
  intro: string;
  doneText: string;
  active: boolean;
  done: boolean;
  step: number;
  stepsTotal: number;
  stepRow: ChainStep | null;
  startedAt: number;
}

function chainRows(content: Readonly<Record<string, unknown>>): EventChainRow[] {
  return Array.isArray(content.EVENT_CHAINS) ? (content.EVENT_CHAINS as EventChainRow[]) : [];
}

export function eventChainRows(ctx: CmdCtx): EventChainRow[] {
  const rows = table<EventChainRow[]>(ctx, 'EVENT_CHAINS');
  return Array.isArray(rows) ? rows : [];
}

function activeChain(view: Record<string, unknown>): Record<string, unknown> {
  return rec(rec(view.flags).eventChain);
}

function doneChains(view: Record<string, unknown>): string[] {
  const raw = rec(view.flags).eventChainDone;
  return Array.isArray(raw) ? raw.map(String) : [];
}

function saveChain(ctx: CmdCtx, chain: Record<string, unknown> | null): void {
  const flags = rec(v(ctx).flags);
  if (chain && chain.id) flags.eventChain = chain;
  else delete flags.eventChain;
  set(ctx, 'flags', flags);
}

const ACT_NAMES = ['一', '二', '三', '四'];

/** 幕间纪事：旁白全部取自内容表，缺省回落 hint / text。 */
function actLine(step: number, stepRow: ChainStep): string {
  const name = ACT_NAMES[step - 1] ?? String(step);
  return `第${name}幕「${stepRow.title}」：${stepRow.logText ?? stepRow.hint ?? stepRow.text}`;
}

export function eventChainView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): EventChainView | null {
  const rows = chainRows(content);
  if (!rows.length) return null;
  const active = activeChain(view);
  const done = doneChains(view);
  const activeId = String(active.id ?? '');
  const row =
    rows.find((item) => item.id === activeId) ??
    rows.find((item) => !done.includes(item.id)) ??
    rows[0];
  if (!row) return null;
  const current = row.id === activeId;
  const step = Math.max(1, Math.min(row.steps.length, n(active.step, 1)));
  return {
    id: row.id,
    title: row.title,
    intro: row.intro,
    doneText: row.doneText,
    active: current,
    done: done.includes(row.id),
    step: current ? step : 1,
    stepsTotal: row.steps.length,
    stepRow: (current ? row.steps[step - 1] : row.steps[0]) ?? null,
    startedAt: n(active.startedAt),
  };
}

export function startEventChain(ctx: CmdCtx, id: string): void {
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `没有这一桩因果：${id}`);
  const view = v(ctx);
  if (String(activeChain(view).id ?? ''))
    throw new CoreError('COMMAND_PRECONDITION', '已有一桩因果未了');
  if (doneChains(view).includes(id))
    throw new CoreError('COMMAND_PRECONDITION', '这段因果已经了结');
  saveChain(ctx, { id, step: 1, startedAt: ctx.s.meta.turn });
  log(ctx, `因果起：${row.intro}`, 'good', 'story');
}

/** 推进第一、二幕；第三幕须斗法，第四幕须抉择。 */
export function advanceEventChain(ctx: CmdCtx): void {
  const view = v(ctx);
  const active = activeChain(view);
  const id = String(active.id ?? '');
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '因果内容缺失');
  const step = Math.max(1, n(active.step, 1));
  const stepRow = row.steps[step - 1];
  if (!stepRow) throw new CoreError('COMMAND_PRECONDITION', '因果已到尽头');
  if (step >= 4) throw new CoreError('COMMAND_PRECONDITION', '须先作出抉择');

  if (step === 1) {
    const cost = Math.max(0, n(stepRow.cost?.stones));
    if (vn(ctx, 'stones') < cost)
      throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}（现 ${vn(ctx, 'stones')}）`);
    if (cost > 0) set(ctx, 'stones', vn(ctx, 'stones') - cost);
    saveChain(ctx, { ...active, step: 2 });
    log(ctx, actLine(step, stepRow), '', 'story');
    return;
  }

  if (step === 2) {
    saveChain(ctx, { ...active, step: 3 });
    log(ctx, actLine(step, stepRow), '', 'story');
    return;
  }

  throw new CoreError('COMMAND_PRECONDITION', '第三幕须先斗法胜出');
}

/** 第三幕的敌人：按当前境界缩放，避免固定数值在后期变成送分。 */
export function chainFoe(
  ctx: CmdCtx,
  stepRow: ChainStep,
): { name: string; power: number; hp: number; hpMax: number; rank: number } {
  const foe = stepRow.foe ?? { name: '无名妖物', power: 10, hp: 100, rank: 1 };
  const realm = Math.max(0, n(rec(ctx.s.domains.cultivate).xRealm));
  const mul = 1 + realm * 0.25;
  const hp = Math.max(1, Math.round(foe.hp * mul));
  return {
    name: foe.name,
    power: Math.max(1, Math.round(foe.power * mul)),
    hp,
    hpMax: hp,
    rank: Math.max(0, Math.round(foe.rank + realm)),
  };
}

/** 战斗胜利回跳：第三幕 → 第四幕。 */
export function resolveEventChainVictory(ctx: CmdCtx, combat: Record<string, unknown>): boolean {
  const origin = rec(combat.origin);
  if (origin.kind !== 'chain') return false;
  const active = activeChain(v(ctx));
  if (!active.id) return false;
  const row = eventChainRows(ctx).find((item) => item.id === String(active.id));
  saveChain(ctx, { ...active, step: 4 });
  const winText = row?.winText?.trim();
  if (winText) log(ctx, winText, 'good', 'story');
  return true;
}

export function failEventChain(ctx: CmdCtx): void {
  const active = activeChain(v(ctx));
  if (!active.id) return;
  const row = eventChainRows(ctx).find((item) => item.id === String(active.id));
  saveChain(ctx, null);
  log(ctx, row?.loseText?.trim() || '这条线索断了。', 'danger', 'story');
}

export function chooseEventChain(ctx: CmdCtx, choiceId: string): void {
  const view = v(ctx);
  const active = activeChain(view);
  const id = String(active.id ?? '');
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '因果内容缺失');
  if (n(active.step, 1) < 4) throw new CoreError('COMMAND_PRECONDITION', '因果尚未走到收束一幕');
  const stepRow = row.steps[3];
  const choice = stepRow?.choices?.find((item) => item.id === choiceId);
  if (!choice) throw new CoreError('COMMAND_PRECONDITION', `没有这个抉择：${choiceId}`);
  // C1：v2 局账本原块损坏/版本过新时拒绝结算（保留原块，不发奖也不覆盖证据）。
  const ledgerRefusal = storyLedgerRefusal(ctx.s);
  if (ledgerRefusal) throw new CoreError('COMMAND_PRECONDITION', ledgerRefusal);
  // C1 收束幂等（第一重：命令前置状态）。第二重在 recordStoryChoice 的账本锁。
  if (doneChains(view).includes(id))
    throw new CoreError('COMMAND_PRECONDITION', '这段因果已经了结');
  if (storyChoiceAlreadySettled(ctx.s, id))
    throw new CoreError('COMMAND_PRECONDITION', '这段因果已经收束，不能重复结算');

  const before = {
    stones: vn(ctx, 'stones'),
    merit: vn(ctx, 'merit'),
    karma: vn(ctx, 'karma'),
    insightXp: vn(ctx, 'insightXp'),
  };
  if (n(choice.stones) !== 0) set(ctx, 'stones', Math.max(0, vn(ctx, 'stones') + n(choice.stones)));
  if (n(choice.merit) !== 0) set(ctx, 'merit', Math.max(0, vn(ctx, 'merit') + n(choice.merit)));
  if (n(choice.karma) !== 0) set(ctx, 'karma', Math.max(0, vn(ctx, 'karma') + n(choice.karma)));
  if (n(choice.insightXp) !== 0)
    set(ctx, 'insightXp', Math.max(0, vn(ctx, 'insightXp') + n(choice.insightXp)));
  // C1 选择账本：仅 v2 局写入；记录实际净增量 + 由内容表 followUps 决定的后续承诺。
  if (storyRulesInfo(ctx.s).mode === 'v2') {
    recordStoryChoice(ctx, {
      chapterId: id,
      chapterTitle: row.title,
      choiceId: choice.id,
      choiceLabel: choice.label,
      deltas: {
        stones: vn(ctx, 'stones') - before.stones,
        merit: vn(ctx, 'merit') - before.merit,
        karma: vn(ctx, 'karma') - before.karma,
        insightXp: vn(ctx, 'insightXp') - before.insightXp,
      },
      followUp: storyFollowUpRuleOf(row, choice.id),
    });
  }

  const flags = rec(v(ctx).flags);
  flags.eventChainDone = [...new Set([...doneChains(view), id])];
  delete flags.eventChain;
  set(ctx, 'flags', flags);
  log(ctx, `因果收束「${choice.label}」：${choice.hint ?? ''}${row.doneText}`, 'good', 'story');
}

export function abandonEventChain(ctx: CmdCtx): void {
  const active = activeChain(v(ctx));
  if (!active.id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === String(active.id));
  saveChain(ctx, null);
  log(ctx, row?.abandonText?.trim() || '你不再追这条线。', '', 'story');
}
