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
 * 多幕事件链（Feat-5B · 方向五；大改版 B1/B2/B7 起为「故事引导线」）。
 *
 * 链状态只存 `meta.flags.eventChain`（当前幕）与 `meta.flags.eventChainDone`（已了结），
 * 另有同域自由形状的 `eventChainDeclined`（这次不去）/ `eventChainResult`（已确认结果回响），
 * 不新增域键、不改存档契约。每一步的文案、花费、敌人与抉择全部来自 `EVENT_CHAINS`，
 * 内核只负责推进与结算，因此加新链只加内容行。
 *
 * 大改版口径：
 * - `start` 只激活，不扣款；第一幕 `advance` 才垫付 `steps[0].cost.stones` 并把实付额记进
 *   `eventChain.depositPaid`（旧档没有该字段时，按 `step > 1` 识别为已垫付全额）。
 * - 已垫成本不退：放下 / 败北 / 抉择收束后的结果回响都写明净变，纪事也取自内容表。
 * - 战斗回跳只认 `origin.kind === 'chain'` 且 `origin.chainId` 与当前 active.id、
 *   `origin.step === 3` 与当前幕都匹配的那一仗；过期 origin 不推进、不断别的链。
 */

export const CHAIN_ACT_NAMES = ['一', '二', '三', '四'];

export interface ChainChoice {
  id: string;
  label: string;
  hint?: string;
  /** 抉择落定后的余韵（B7）：缺省回落 hint。 */
  resultText?: string;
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
  /** 卷名（「第一卷」）；缺省按空串。 */
  volume?: string;
  /** 受邀首屏的短标题与引子；缺省回落 title / intro。 */
  teaserTitle?: string;
  teaserText?: string;
  /** 定金说明：已垫成本不退（内容表口径）。 */
  depositNote?: string;
  /** 退路说明。 */
  retreatText?: string;
  /** 缺灵石时的可达来源提示。 */
  earnHint?: string;
  intro: string;
  steps: ChainStep[];
  doneText: string;
  winText?: string;
  loseText?: string;
  abandonText?: string;
  /** C1：收束选项的结构化后果（键为 choiceId）；缺省表示只记选择事实，不产生承诺。 */
  followUps?: Record<string, unknown>;
  /** 这次不去：回响与纪事。 */
  declineText?: string;
  declineLog?: string;
  /** 第三幕斗法遁走、回到原幕时的一句回响。 */
  fleeText?: string;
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

/** `meta.flags.eventChain` 的自由形状（旧档可能只有 id/step/startedAt）。 */
export interface ActiveChainRecord {
  id: string;
  step: number;
  startedAt?: number;
  /** 第一幕 advance 时实付的灵石；旧档缺省时按 step>1 识别为全额。 */
  depositPaid?: number;
  depositAt?: number;
  /** 第三幕已开战但尚未分胜负（用于遁走回响；战斗失败/胜利都会清掉或推进）。 */
  battleStarted?: boolean;
  [key: string]: unknown;
}

export type ChainOutcomeKind = 'chosen' | 'abandoned' | 'declined' | 'lost';

export interface ChainAmounts {
  stones: number;
  merit: number;
  karma: number;
  insightXp: number;
}

/** `meta.flags.eventChainResult`：已确认结果回响，客户端只读展示。 */
export interface ChainResultRecord {
  seq: number;
  id: string;
  title: string;
  kind: ChainOutcomeKind;
  choiceId?: string;
  choiceLabel?: string;
  /** 主回响文本（取自内容表：resultText / abandonText / loseText / declineText）。 */
  text: string;
  /** 副文本（内容表 doneText / loseText / abandonText 等）。 */
  note?: string;
  deposit: number;
  depositRetained: boolean;
  depositNote?: string;
  /** 抉择的直接加减（未扣垫付）。 */
  gross: ChainAmounts;
  /** 自接起这一程以来的实际净变（灵石已扣垫付）。 */
  net: ChainAmounts;
  turn: number;
  year: number;
  month: number;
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

export function declinedChains(view: Record<string, unknown>): string[] {
  const raw = rec(view.flags).eventChainDeclined;
  return Array.isArray(raw) ? raw.map(String) : [];
}

export function chainResultOf(view: Record<string, unknown>): ChainResultRecord | null {
  const raw: unknown = rec(view.flags).eventChainResult;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  return r as unknown as ChainResultRecord;
}

/** 当前 active 链（只读；无链返回 null）。 */
export function activeChainOf(view: Record<string, unknown>): ActiveChainRecord | null {
  const raw: unknown = rec(view.flags).eventChain;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  const step = Math.max(1, n(r.step, 1));
  return { ...(r as ActiveChainRecord), id: r.id, step };
}

export function chainStepCost(row: EventChainRow, stepIndex = 1): number {
  return Math.max(0, n(row.steps[Math.max(0, stepIndex - 1)]?.cost?.stones));
}

/**
 * 已垫付额：新档读 `depositPaid`；旧档没有该字段时按 `step > 1` 识别为已垫第一幕全额。
 * 绝不再按余额反推，也不重复扣。
 */
export function depositPaidOf(active: Record<string, unknown>, row: EventChainRow): number {
  if (Object.prototype.hasOwnProperty.call(active, 'depositPaid')) {
    return Math.max(0, n(active.depositPaid));
  }
  return Math.max(1, n(active.step, 1)) > 1 ? chainStepCost(row, 1) : 0;
}

function saveChain(ctx: CmdCtx, chain: Record<string, unknown> | null): void {
  const flags = rec(v(ctx).flags);
  if (chain && chain.id) flags.eventChain = chain;
  else delete flags.eventChain;
  set(ctx, 'flags', flags);
}

function saveFlags(ctx: CmdCtx, patch: Record<string, unknown>): void {
  const flags = { ...rec(v(ctx).flags), ...patch };
  for (const key of Object.keys(patch)) {
    if (patch[key] === undefined) delete flags[key];
  }
  set(ctx, 'flags', flags);
}

function emptyAmounts(): ChainAmounts {
  return { stones: 0, merit: 0, karma: 0, insightXp: 0 };
}

function writeResult(
  ctx: CmdCtx,
  base: Omit<ChainResultRecord, 'seq' | 'turn' | 'year' | 'month'>,
): ChainResultRecord {
  const flags = rec(v(ctx).flags);
  const seq = Math.max(0, n(flags.eventChainResultSeq)) + 1;
  const view = v(ctx);
  const record: ChainResultRecord = {
    ...base,
    seq,
    turn: ctx.s.meta.turn,
    year: n(view.year),
    month: n(view.month),
  };
  saveFlags(ctx, { eventChainResult: record, eventChainResultSeq: seq });
  return record;
}

/** 幕间纪事：旁白全部取自内容表，缺省回落 hint / text。 */
export function actLine(step: number, stepRow: ChainStep): string {
  const name = CHAIN_ACT_NAMES[step - 1] ?? String(step);
  return `第${name}幕「${stepRow.title}」：${stepRow.logText ?? stepRow.hint ?? stepRow.text}`;
}

/**
 * 当前应展示的链行（只读、不落状态）：
 * - 有 active 且内容里有该链 → 该链（续原链，不因新默认开篇被顶掉）；
 * - 没有任何了结/婉拒记录（新局）→ 默认开篇 `qingyue_yaolu`（缺省回落首行）；
 * - 已有记录 → 按原规则顺序跳过 done 与 declined，取第一条未了结、未被婉拒的；
 * - 全部跳过（都做完了 / 都婉拒了）→ 不再主动 offer：
 *   · 有已了结记录时返回最后一条已了结行（`offer:false, done:true`），只供旧档「已了·走到了头」摘要；
 *   · 无可了结记录（全部婉拒）→ 返回 null（显式手动开始入口仍可 start 指定 id）。
 * 绝不重邀已了结/已婉拒的链，也绝不凭余额或 done 反推旧抉择结果。
 */
export interface CurrentChain {
  row: EventChainRow;
  active: boolean;
  offer: boolean;
  done: boolean;
}

export function currentChainOf(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): CurrentChain | null {
  const rows = chainRows(content);
  if (!rows.length) return null;
  const activeId = String(activeChain(view).id ?? '');
  const done = doneChains(view);
  const declined = declinedChains(view);
  if (activeId) {
    const activeRow = rows.find((item) => item.id === activeId);
    if (activeRow)
      return { row: activeRow, active: true, offer: false, done: done.includes(activeRow.id) };
  }
  const fresh = !done.length && !declined.length && !activeId;
  const candidate = fresh
    ? (rows.find((item) => item.id === 'qingyue_yaolu') ?? rows[0])
    : rows.find((item) => !done.includes(item.id) && !declined.includes(item.id));
  if (candidate)
    return { row: candidate, active: false, offer: true, done: done.includes(candidate.id) };
  const lastDoneId = [...done].reverse().find((id) => rows.some((item) => item.id === id));
  const lastDoneRow = lastDoneId ? rows.find((item) => item.id === lastDoneId) : undefined;
  if (lastDoneRow) {
    return { row: lastDoneRow, active: false, offer: false, done: true };
  }
  return null;
}

export function eventChainView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): EventChainView | null {
  // 旧档 EventChainCard 只拿得到 legacy view，拿不到 storyRules 版本标记：
  // 这里必须永远保持大改版前的选链与展示口径，新引导只走 journeyView。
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

/** 无 storyRules.version===2 标记的旧档：原命令逐字语义，start 不扣、首幕 advance 扣、不写新回响。 */
function isStoryRulesV2(ctx: CmdCtx): boolean {
  return n(rec(rec(rec(ctx.s.domains.meta).storyRules)).version) === 2;
}

function legacyStartEventChain(ctx: CmdCtx, id: string): void {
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

function legacyAdvanceEventChain(ctx: CmdCtx): void {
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

function legacyChooseEventChain(ctx: CmdCtx, choiceId: string): void {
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

function legacyAbandonEventChain(ctx: CmdCtx): void {
  const active = activeChain(v(ctx));
  if (!active.id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === String(active.id));
  saveChain(ctx, null);
  log(ctx, row?.abandonText?.trim() || '你不再追这条线。', '', 'story');
}

export function startEventChain(ctx: CmdCtx, id: string): void {
  if (!isStoryRulesV2(ctx)) return legacyStartEventChain(ctx, id);
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', `没有这一桩因果：${id}`);
  const view = v(ctx);
  if (String(activeChain(view).id ?? ''))
    throw new CoreError('COMMAND_PRECONDITION', '已有一桩因果未了');
  if (doneChains(view).includes(id))
    throw new CoreError('COMMAND_PRECONDITION', '这段因果已经了结');
  // 这次不去之后又改了主意：把该链从婉拒名单里拿掉。start 只激活，不扣款。
  // 旧结果回响（婉拒/放下/败北）在新起一程时清掉，避免拿着旧回响配新幕。
  const declined = declinedChains(view).filter((item) => item !== id);
  saveFlags(ctx, { eventChainDeclined: declined, eventChainResult: undefined });
  saveChain(ctx, {
    id,
    step: 1,
    startedAt: ctx.s.meta.turn,
    depositPaid: 0,
  });
  log(ctx, `因果起：${row.intro}`, 'good', 'story');
}

/** 推进第一、二幕；第三幕须斗法，第四幕须抉择。首幕 advance 才垫付，且只扣一次。 */
export function advanceEventChain(ctx: CmdCtx): void {
  if (!isStoryRulesV2(ctx)) return legacyAdvanceEventChain(ctx);
  const view = v(ctx);
  const active = activeChain(view);
  const id = String(active.id ?? '');
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '因果内容缺失');
  const step = Math.max(1, n(active.step, 1));
  const stepRow = row.steps[step - 1];
  if (!stepRow) throw new CoreError('COMMAND_PRECONDITION', '因果已到尽头');
  if (step === 3) throw new CoreError('COMMAND_PRECONDITION', '第三幕须先斗法胜出');
  if (step >= 4) throw new CoreError('COMMAND_PRECONDITION', '须先作出抉择');

  // 旧档在首幕但没有 depositPaid：视为尚未垫付（depositPaidOf 对 step===1 返回 0）。
  const alreadyPaid = depositPaidOf(active, row);

  if (step === 1) {
    const cost = chainStepCost(row, 1);
    // 幂等护栏：若状态里 alreadyPaid 已覆盖成本（例如异常重入），不再二次扣款。
    const due = Math.max(0, cost - alreadyPaid);
    if (due > 0 && vn(ctx, 'stones') < due)
      throw new CoreError('COMMAND_PRECONDITION', `灵石不足 ${cost}（现 ${vn(ctx, 'stones')}）`);
    if (due > 0) set(ctx, 'stones', vn(ctx, 'stones') - due);
    saveChain(ctx, {
      ...active,
      step: 2,
      depositPaid: Math.max(alreadyPaid, cost),
      depositAt: ctx.s.meta.turn,
    });
    log(ctx, actLine(step, stepRow), '', 'story');
    return;
  }

  if (step === 2) {
    saveChain(ctx, { ...active, step: 3, depositPaid: alreadyPaid });
    log(ctx, actLine(step, stepRow), '', 'story');
    return;
  }

  throw new CoreError('COMMAND_PRECONDITION', '第三幕须先斗法胜出');
}

/**
 * 第三幕敌人按当前境界缩放；`realm` 为已读到的 xRealm。
 * journey 只读查询复用同一个 `scaleChainFoe`，不复制公式。
 */
export function scaleChainFoe(
  foe: { name: string; power: number; hp: number; rank: number } | undefined,
  realmInput: number,
): { name: string; power: number; hp: number; hpMax: number; rank: number } {
  const base = foe ?? { name: '无名妖物', power: 10, hp: 100, rank: 1 };
  const realm = Math.max(0, n(realmInput));
  const mul = 1 + realm * 0.25;
  const hp = Math.max(1, Math.round(base.hp * mul));
  return {
    name: base.name,
    power: Math.max(1, Math.round(base.power * mul)),
    hp,
    hpMax: hp,
    rank: Math.max(0, Math.round(base.rank + realm)),
  };
}

/** 第三幕的敌人：按当前境界缩放，避免固定数值在后期变成送分。 */
export function chainFoe(
  ctx: CmdCtx,
  stepRow: ChainStep,
): { name: string; power: number; hp: number; hpMax: number; rank: number } {
  const realm = Math.max(0, n(rec(ctx.s.domains.cultivate).xRealm));
  return scaleChainFoe(stepRow.foe, realm);
}

/**
 * 战斗胜利回跳：仅当 `origin.kind === 'chain'`、`origin.chainId === 当前 active.id`、
 * `origin.step === 3` 且当前幕正是第三幕时，才把这一步推进到第四幕。
 * 过期 / 别条链 / 同链但幕不对的 origin 一律返回 false，不落任何状态。
 */
export function resolveEventChainVictory(ctx: CmdCtx, combat: Record<string, unknown>): boolean {
  if (!isStoryRulesV2(ctx)) {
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
  const origin = rec(rec(combat).origin);
  if (origin.kind !== 'chain') return false;
  const active = activeChain(v(ctx));
  const activeId = String(active.id ?? '');
  if (!activeId) return false;
  if (String(origin.chainId ?? '') !== activeId) return false;
  if (n(origin.step) !== 3) return false;
  if (n(active.step, 1) !== 3) return false;
  const row = eventChainRows(ctx).find((item) => item.id === activeId);
  saveChain(ctx, {
    ...active,
    step: 4,
    depositPaid: depositPaidOf(active, row ?? ({ steps: [] } as unknown as EventChainRow)),
  });
  const winText = row?.winText?.trim();
  if (winText) log(ctx, winText, 'good', 'story');
  return true;
}

/**
 * 第三幕落败：断线（清除 active，不加 done，保持旧规则可被再次邀约），
 * 写入「败北」结果回响，已垫定金不退。
 * `combat` 传入时校验 origin 与当前链/幕匹配，过期原局失败不牵连别条链。
 */
export function failEventChain(ctx: CmdCtx, combat?: Record<string, unknown>): boolean {
  if (!isStoryRulesV2(ctx)) {
    const active = activeChain(v(ctx));
    if (!active.id) return false;
    const row = eventChainRows(ctx).find((item) => item.id === String(active.id));
    saveChain(ctx, null);
    log(ctx, row?.loseText?.trim() || '这条线索断了。', 'danger', 'story');
    return false;
  }
  const active = activeChain(v(ctx));
  const activeId = String(active.id ?? '');
  if (!activeId) return false;
  if (combat) {
    const origin = rec(rec(combat).origin);
    if (origin.kind !== 'chain') return false;
    if (String(origin.chainId ?? '') !== activeId) return false;
    if (n(origin.step) !== 3) return false;
    if (n(active.step, 1) !== 3) return false;
  }
  const row = eventChainRows(ctx).find((item) => item.id === activeId);
  const deposit = row ? depositPaidOf(active, row) : 0;
  saveChain(ctx, null);
  // 败北即断线：不再自动重邀；玩家仍可从「重新接起」手动再走一程。
  saveFlags(ctx, { eventChainDeclined: [...new Set([...declinedChains(v(ctx)), activeId])] });
  const text = row?.loseText?.trim() || '这条线索断了。';
  log(ctx, text, 'danger', 'story');
  if (row) {
    writeResult(ctx, {
      id: row.id,
      title: row.title,
      kind: 'lost',
      text,
      note: '',
      deposit,
      depositRetained: deposit > 0,
      depositNote: row.depositNote,
      gross: emptyAmounts(),
      net: { stones: -deposit, merit: 0, karma: 0, insightXp: 0 },
    });
  }
  return true;
}

export function chooseEventChain(ctx: CmdCtx, choiceId: string): void {
  if (!isStoryRulesV2(ctx)) return legacyChooseEventChain(ctx, choiceId);
  const view = v(ctx);
  const active = activeChain(view);
  const id = String(active.id ?? '');
  if (!id) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === id);
  if (!row) throw new CoreError('COMMAND_PRECONDITION', '因果内容缺失');
  const step = n(active.step, 1);
  if (step < 4) throw new CoreError('COMMAND_PRECONDITION', '因果尚未走到收束一幕');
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

  const deposit = depositPaidOf(active, row);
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
  // C1 选择账本：记录实际净增量 + 由内容表 followUps 决定的后续承诺。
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

  const flags = rec(v(ctx).flags);
  flags.eventChainDone = [...new Set([...doneChains(view), id])];
  delete flags.eventChain;
  set(ctx, 'flags', flags);

  const gross: ChainAmounts = {
    stones: n(choice.stones),
    merit: n(choice.merit),
    karma: n(choice.karma),
    insightXp: n(choice.insightXp),
  };
  const net: ChainAmounts = {
    stones: gross.stones - deposit,
    merit: gross.merit,
    karma: gross.karma,
    insightXp: gross.insightXp,
  };
  writeResult(ctx, {
    id: row.id,
    title: row.title,
    kind: 'chosen',
    choiceId: choice.id,
    choiceLabel: choice.label,
    text: (choice.resultText ?? choice.hint ?? '').trim(),
    note: row.doneText,
    deposit,
    depositRetained: deposit > 0,
    depositNote: row.depositNote,
    gross,
    net,
  });
  const depositNote = deposit > 0 ? row.depositNote?.trim() || `已垫的 ${deposit} 灵石不退。` : '';
  log(
    ctx,
    `因果收束「${choice.label}」：${choice.hint ?? ''}${row.doneText}${depositNote}`,
    'good',
    'story',
  );
}

/** 这次不去：整条链 0 扣款、不 start、不写 active，只记 declined 与回响。 */
export function declineEventChain(ctx: CmdCtx): void {
  if (!isStoryRulesV2(ctx)) throw new CoreError('COMMAND_PRECONDITION', '未知的因果动作：decline');
  const view = v(ctx);
  if (String(activeChain(view).id ?? ''))
    throw new CoreError('COMMAND_PRECONDITION', '已有一桩因果未了，若要放下请走「暂且放下」');
  const current = currentChainOf(view, { EVENT_CHAINS: eventChainRows(ctx) });
  if (!current || !current.offer || current.done)
    throw new CoreError('COMMAND_PRECONDITION', '眼下没有可婉拒的因果');
  const { row } = current;
  const declined = [...new Set([...declinedChains(view), row.id])];
  saveFlags(ctx, { eventChainDeclined: declined });
  const text = row.declineText?.trim() || `你没有接下「${row.title}」。`;
  const logLine = row.declineLog?.trim() || `因果未接：${text}`;
  writeResult(ctx, {
    id: row.id,
    title: row.title,
    kind: 'declined',
    text,
    note: '',
    deposit: 0,
    depositRetained: false,
    depositNote: row.depositNote,
    gross: emptyAmounts(),
    net: emptyAmounts(),
  });
  log(ctx, logLine, '', 'story');
}

/** 暂且放下：清除 active，写「放下」结果回响；已垫成本不退（内容表口径）。 */
export function abandonEventChain(ctx: CmdCtx): void {
  if (!isStoryRulesV2(ctx)) return legacyAbandonEventChain(ctx);
  const active = activeChain(v(ctx));
  const activeId = String(active.id ?? '');
  if (!activeId) throw new CoreError('COMMAND_PRECONDITION', '眼下没有未了的因果');
  const row = eventChainRows(ctx).find((item) => item.id === activeId);
  const deposit = row ? depositPaidOf(active, row) : 0;
  saveChain(ctx, null);
  // 放下即退场：不再自动重邀；要回头仍可从「重新接起」手动接回。已垫成本不退。
  saveFlags(ctx, { eventChainDeclined: [...new Set([...declinedChains(v(ctx)), activeId])] });
  const text = row?.abandonText?.trim() || '你不再追这条线。';
  const depositNote = deposit > 0 ? row?.depositNote?.trim() || `已垫的 ${deposit} 灵石不退。` : '';
  if (row) {
    writeResult(ctx, {
      id: row.id,
      title: row.title,
      kind: 'abandoned',
      text,
      note: depositNote,
      deposit,
      depositRetained: deposit > 0,
      depositNote: row.depositNote,
      gross: emptyAmounts(),
      net: { stones: -deposit, merit: 0, karma: 0, insightXp: 0 },
    });
  }
  log(ctx, `${text}${depositNote}`, deposit > 0 ? 'danger' : '', 'story');
}
