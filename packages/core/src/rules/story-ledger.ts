import type { CmdCtx } from '../engine/ctx.ts';
import { isDomainRecord } from '../state/domains.ts';
import {
  STORY_LEDGER_VERSION,
  StoryCommitmentKindSchema,
  StoryDeltasSchema,
  StoryLedgerSchema,
  addStoryMonths,
  effectiveStoryCommitmentStatus,
  emptyStoryLedger,
  isStoryPromptWindowOpen,
  readStoryLedger,
  storyMonthLabel,
  storyRulesInfo,
  storyTimeOf,
  writeStoryLedger,
  type StoryCommitment,
  type StoryCommitmentClose,
  type StoryCommitmentKind,
  type StoryCommitmentStatus,
  type StoryDeltas,
  type StoryLedger,
  type StoryLedgerReadStatus,
  type StoryLedgerTime,
  type StoryMonth,
  type StoryRulesInfo,
} from '../state/story-ledger.ts';
import type { GameState } from '../state/types.ts';
import { arr, num, rec } from './base.ts';

/**
 * C1「版本与承诺」规则层（纯 core，不碰 UI / goal）。
 *
 * - 收束记账：`recordStoryChoice`（仅 v2 局；账本已有该章节 = 幂等锁，直接返回不写）。
 * - 承诺后果：deliver → `ask_supply`（下一次符合条件可先问同一买家供需）；
 *   keep → `cash_only`（下一笔同类订单须现结，完成一次真实现货交易后恢复）。
 * - 查询：`storyLedgerView` / `storyFollowUps` / `canAskSupply` / `requiresCashSettlement`
 *   全部只读，不改 state、不产生事件、不读时钟与随机。
 * - 旧档（无 `meta.storyRules`）一律 legacy：不写账本、不产生承诺；查询只会把
 *   `flags.eventChainDone` 里没有账本证据的章节标成「已了结，选择与净变不明」。
 */

export const STORY_UNKNOWN_CHOICE_TEXT = '已了结，选择与净变不明';

/** 内容表里挂在 `EVENT_CHAINS[].followUps[choiceId]` 的结构化后果。 */
export interface StoryFollowUpRule {
  kind: StoryCommitmentKind;
  npcId: string;
  placeId: string;
  /** 订单类别（如供需单的 `supply_gap`）；ask_supply 可为 null。 */
  orderKind: string | null;
  /** 期限月数（含结算当月）。 */
  months: number;
  /** 文本模板，占位符：{chapter} {choice} {buyer} {npc} {place} {until}。 */
  text: string;
}

/** 解析某章节某选项的 followUp；未配置或不完整时返回 null（只记选择事实，不造承诺）。 */
export function storyFollowUpRuleOf(row: unknown, choiceId: string): StoryFollowUpRule | null {
  const followUps = rec(rec(row).followUps);
  const raw = rec(followUps[choiceId]);
  const kind = StoryCommitmentKindSchema.safeParse(raw.kind);
  if (!kind.success) return null;
  const npcId = typeof raw.npcId === 'string' ? raw.npcId.trim() : '';
  const placeId = typeof raw.placeId === 'string' ? raw.placeId.trim() : '';
  if (!npcId || !placeId) return null;
  const orderKind =
    typeof raw.orderKind === 'string' && raw.orderKind.trim() ? raw.orderKind.trim() : null;
  const months = Math.max(1, Math.trunc(num(raw.months, 6)));
  const text = typeof raw.text === 'string' ? raw.text : '';
  return { kind: kind.data, npcId, placeId, orderKind, months, text };
}

export interface StoryChoiceRecordInput {
  chapterId: string;
  chapterTitle: string;
  choiceId: string;
  choiceLabel: string;
  /** 本次收束实际结算的净增量。 */
  deltas: StoryDeltas;
  followUp: StoryFollowUpRule | null;
}

/** 账本幂等锁（第二重）：v2 局且账本已有该章节的收束事实。 */
export function storyChoiceAlreadySettled(state: GameState, chapterId: string): boolean {
  if (storyRulesInfo(state).mode !== 'v2') return false;
  const read = readStoryLedger(state);
  return read.ok && read.ledger.choices.some((entry) => entry.chapterId === chapterId);
}

/**
 * v2 局若账本原块损坏或版本高于本内核，返回拒绝原因（命令应据此失败：不结算、不发奖、
 * 不覆盖原块）；账本健康、尚未建账或非 v2 局返回 null。
 */
export function storyLedgerRefusal(state: GameState): string | null {
  if (storyRulesInfo(state).mode !== 'v2') return null;
  const read = readStoryLedger(state);
  if (read.ok) return null;
  return `选择账本不可读（${read.status}：${read.issue}），拒绝结算以保留原始记录`;
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([a-zA-Z]+)\}/g, (match, key: string) => vars[key] ?? match);
}

function npcRowOf(
  content: Readonly<Record<string, unknown>>,
  npcId: string,
): Record<string, unknown> | null {
  for (const pool of [content.NPC_POOL, content.NPC_EXT]) {
    const hit = arr(pool)
      .map((item) => rec(item))
      .find((item) => String(item.id ?? '') === npcId);
    if (hit) return hit;
  }
  return null;
}

function placeRowOf(
  content: Readonly<Record<string, unknown>>,
  placeId: string,
): Record<string, unknown> | null {
  const hit = arr(content.LOCATIONS)
    .map((item) => rec(item))
    .find((item) => String(item.id ?? '') === placeId);
  return hit ?? null;
}

function npcIsKnownDead(state: GameState, npcId: string): boolean {
  const npcDomain = isDomainRecord(state.domains.npc) ? state.domains.npc : {};
  const rows = rec(npcDomain.npcs);
  if (!(npcId in rows)) return false;
  const npc = rec(rows[npcId]);
  return npc.alive === false || rec(npc.life).state === 'fallen';
}

/**
 * 记一笔不可变选择事实（+ 可选承诺）。仅 v2 局生效；非 v2 直接返回 null。
 * 同一 chapterId 已有记录时不再写（幂等锁），不会二次发奖或改账。
 */
export function recordStoryChoice(ctx: CmdCtx, input: StoryChoiceRecordInput): StoryLedger | null {
  if (storyRulesInfo(ctx.s).mode !== 'v2') return null;
  const read = readStoryLedger(ctx.s);
  // 损坏/未知版本：不把空账本写回，原块原样保留，返回 null 表示未记账。
  if (!read.ok) return null;
  const ledger = read.ledger;
  if (ledger.choices.some((entry) => entry.chapterId === input.chapterId)) return null;
  const at = storyTimeOf(ctx.s.meta);
  const deltas = StoryDeltasSchema.parse(input.deltas);
  const choice = {
    id: `choice:${input.chapterId}`,
    chapterId: input.chapterId,
    chapterTitle: input.chapterTitle,
    choiceId: input.choiceId,
    choiceLabel: input.choiceLabel,
    at,
    deltas,
  };
  const ledgerNext: StoryLedger = {
    version: STORY_LEDGER_VERSION,
    choices: [...ledger.choices, choice],
    commitments: [...ledger.commitments],
  };
  const rule = input.followUp;
  if (rule && !ledgerNext.commitments.some((item) => item.chapterId === input.chapterId)) {
    const npc = npcRowOf(ctx.c, rule.npcId);
    const place = placeRowOf(ctx.c, rule.placeId);
    const commitment: StoryCommitment = {
      id: `commitment:${input.chapterId}`,
      chapterId: input.chapterId,
      chapterTitle: input.chapterTitle,
      choiceId: input.choiceId,
      choiceLabel: input.choiceLabel,
      kind: rule.kind,
      npcId: rule.npcId,
      npcName: npc && typeof npc.name === 'string' && npc.name ? npc.name : rule.npcId,
      placeId: rule.placeId,
      placeName: place && typeof place.name === 'string' && place.name ? place.name : rule.placeId,
      orderKind: rule.orderKind,
      createdAt: at,
      until: addStoryMonths(at, rule.months),
      status: 'active',
      closedAt: null,
      closedBy: null,
      promptTemplate: rule.text,
    };
    ledgerNext.commitments.push(commitment);
  }
  if (!writeStoryLedger(ctx.s, StoryLedgerSchema.parse(ledgerNext))) return null;
  return ledgerNext;
}

export interface StoryCashTrade {
  /** 订单类别（供需槽位的 `slot.kind`，如 `supply_gap`）。 */
  orderKind: string;
  slotId: string;
  batch: number;
  reward: number;
  /**
   * 可选：明确指定要清结的那条承诺（须为 active 的 `cash_only` 且类别一致）。
   * 缺省按账本顺序只清结**最早一条**匹配承诺；一次真实现货只清一条，绝不把同类承诺一起清掉。
   */
  commitmentId?: string;
}

/**
 * 真实现货交易入账后的恢复钩子：现金奖励 > 0 且订单类别匹配时，
 * 只把**一条** active 的 `cash_only` 承诺标成 `settled`（显式 `commitmentId` 优先，否则账本中
 * 最早的一条），避免多条同类承诺互相冲销。非 v2 局或账本不可读时不动任何东西。
 */
export function settleStoryCashOnlyForSupply(ctx: CmdCtx, trade: StoryCashTrade): string[] {
  if (storyRulesInfo(ctx.s).mode !== 'v2') return [];
  if (!(trade.reward > 0)) return [];
  const read = readStoryLedger(ctx.s);
  if (!read.ok) return [];
  const ledger = read.ledger;
  const at = storyTimeOf(ctx.s.meta);
  const matches = (item: StoryCommitment): boolean =>
    item.kind === 'cash_only' &&
    item.status === 'active' &&
    item.orderKind === trade.orderKind &&
    (trade.commitmentId === undefined || item.id === trade.commitmentId);
  const target = ledger.commitments.find(matches);
  if (!target) return [];
  const commitments = ledger.commitments.map((item) =>
    item.id === target.id
      ? {
          ...item,
          status: 'settled' as const,
          closedAt: at,
          closedBy: {
            kind: 'supply_deliver',
            slotId: trade.slotId,
            batch: trade.batch,
            reward: trade.reward,
          },
        }
      : item,
  );
  if (!writeStoryLedger(ctx.s, { ...ledger, commitments })) return [];
  return [target.id];
}

/** 纯状态迁移（供后续 C2 在真正“问过供需”后调用）：把一条 active 的 ask_supply 标成 used。 */
export function markStoryCommitmentUsed(
  ledger: StoryLedger,
  commitmentId: string,
  at: StoryLedgerTime,
): StoryLedger {
  const target = ledger.commitments.find((item) => item.id === commitmentId);
  if (!target || target.status !== 'active' || target.kind !== 'ask_supply') return ledger;
  return {
    ...ledger,
    commitments: ledger.commitments.map((item) =>
      item.id === commitmentId
        ? { ...item, status: 'used' as const, closedAt: at, closedBy: { kind: 'ask_supply' } }
        : item,
    ),
  };
}

/**
 * 是否可以按守约记录先向同一买家问供需（C2 命令可把它当可用性门槛）。
 * 只读；可选 npcId 过滤。买家已明确身故时返回 false；过了提示期限 → false。
 */
export function canAskSupply(state: GameState, npcId?: string): boolean {
  if (storyRulesInfo(state).mode !== 'v2') return false;
  const read = readStoryLedger(state);
  if (!read.ok) return false;
  const now = { year: state.meta.year, month: state.meta.month };
  return read.ledger.commitments.some(
    (item) =>
      item.kind === 'ask_supply' &&
      effectiveStoryCommitmentStatus(item, now) === 'active' &&
      (npcId === undefined || item.npcId === npcId) &&
      !npcIsKnownDead(state, item.npcId),
  );
}

/**
 * 下一笔同类订单是否必须现结（C2 的供药/交付命令应据此跳过赊账或要求先付现）。
 * 只读；条件不随提示期限消失，直到一次真实现货交易入账把承诺标成 settled。
 */
export function requiresCashSettlement(state: GameState, orderKind = 'supply_gap'): boolean {
  if (storyRulesInfo(state).mode !== 'v2') return false;
  const read = readStoryLedger(state);
  if (!read.ok) return false;
  return read.ledger.commitments.some(
    (item) => item.kind === 'cash_only' && item.status === 'active' && item.orderKind === orderKind,
  );
}

export interface StoryChoiceView {
  chapterId: string;
  chapterTitle: string;
  resolved: boolean;
  choiceId: string | null;
  choiceLabel: string | null;
  at: StoryLedgerTime | null;
  deltas: StoryDeltas | null;
  summary: string;
  /** 旧档仅有 eventChainDone、无账本证据：只说明已了结，不猜选择与净变。 */
  legacyUnknown: boolean;
}

export interface StoryCommitmentView {
  id: string;
  chapterId: string;
  chapterTitle: string;
  choiceId: string;
  choiceLabel: string;
  kind: StoryCommitmentKind;
  status: StoryCommitmentStatus;
  npcId: string;
  npcName: string;
  npcRole: string | null;
  placeId: string;
  placeName: string;
  orderKind: string | null;
  createdAt: StoryLedgerTime;
  until: StoryMonth;
  untilLabel: string;
  closedAt: StoryLedgerTime | null;
  closedBy: StoryCommitmentClose | null;
  /** 提示窗口是否仍开着（到 until 当月为止）。 */
  promptOpen: boolean;
  /** 已解析的真实文本（仅 active 且窗口开着时有值），否则 null。 */
  prompt: string | null;
  canAskSupply: boolean;
  requiresCashSettlement: boolean;
}

export interface StoryLedgerView {
  rules: StoryRulesInfo;
  /**
   * 账本原块的读取状态。`legacy` = 非 v2 规则（旧档或不认识的规则版本，不由本内核解读）；
   * `absent` = v2 局尚未记过；`recorded` = 正常；`corrupt`/`unsupported` = 原块不可读，
   * 此时 choices 里只可能来自 done 标记的“不明”条目，commitments 为空，不代表没有历史。
   */
  ledgerStatus: StoryLedgerReadStatus | 'legacy';
  /** 账本不可读时的原因（corrupt/unsupported），否则 null。 */
  ledgerIssue: string | null;
  choices: StoryChoiceView[];
  commitments: StoryCommitmentView[];
}

function chainRows(content: Readonly<Record<string, unknown>>): Record<string, unknown>[] {
  return arr(content.EVENT_CHAINS).map((item) => rec(item));
}

function choiceLabelOf(row: Record<string, unknown> | null, choiceId: string): string | null {
  if (!row) return null;
  const step = rec(arr(row.steps)[3]);
  const choice = arr(step.choices)
    .map((item) => rec(item))
    .find((item) => String(item.id ?? '') === choiceId);
  const label = choice && typeof choice.label === 'string' ? choice.label : '';
  return label || null;
}

/**
 * 未来 UI 的纯只读查询：规则版本 + 已记录选择（含旧档“不明”）+ 承诺后果。
 * 不改 state、不写日志、不读时钟随机；返回的都是新对象。
 */
export function storyLedgerView(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
): StoryLedgerView {
  const rules = storyRulesInfo(state);
  let ledger = emptyStoryLedger();
  let ledgerStatus: StoryLedgerView['ledgerStatus'] = 'legacy';
  let ledgerIssue: string | null = null;
  if (rules.mode === 'v2') {
    const read = readStoryLedger(state);
    if (read.ok) {
      ledger = read.ledger;
      ledgerStatus = read.status;
    } else {
      ledgerStatus = read.status;
      ledgerIssue = read.issue;
    }
  }
  const now = { year: state.meta.year, month: state.meta.month };
  const rows = chainRows(content);
  const chainRow = (id: string): Record<string, unknown> | null =>
    rows.find((row) => String(row.id ?? '') === id) ?? null;

  const choices: StoryChoiceView[] = ledger.choices.map((entry) => {
    const row = chainRow(entry.chapterId);
    const rowTitle = row && typeof row.title === 'string' ? row.title : '';
    const chapterTitle = entry.chapterTitle || rowTitle || entry.chapterId;
    const choiceLabel = entry.choiceLabel || choiceLabelOf(row, entry.choiceId) || entry.choiceId;
    return {
      chapterId: entry.chapterId,
      chapterTitle,
      resolved: true,
      choiceId: entry.choiceId,
      choiceLabel,
      at: { ...entry.at },
      deltas: { ...entry.deltas },
      summary: `${chapterTitle}「${choiceLabel}」`,
      legacyUnknown: false,
    };
  });

  const recorded = new Set(ledger.choices.map((entry) => entry.chapterId));
  const meta = isDomainRecord(state.domains.meta) ? state.domains.meta : {};
  const done = arr(rec(meta.flags).eventChainDone);
  for (const rawId of done) {
    const id = String(rawId);
    if (!id || recorded.has(id)) continue;
    const row = chainRow(id);
    choices.push({
      chapterId: id,
      chapterTitle: row && typeof row.title === 'string' ? row.title : id,
      resolved: false,
      choiceId: null,
      choiceLabel: null,
      at: null,
      deltas: null,
      summary: STORY_UNKNOWN_CHOICE_TEXT,
      legacyUnknown: true,
    });
  }

  const commitments: StoryCommitmentView[] = ledger.commitments.map((item) => {
    const npc = npcRowOf(content, item.npcId);
    const place = placeRowOf(content, item.placeId);
    const npcName = npc && typeof npc.name === 'string' && npc.name ? npc.name : item.npcName;
    const npcRole = npc && typeof npc.role === 'string' && npc.role ? npc.role : null;
    const placeName =
      place && typeof place.name === 'string' && place.name ? place.name : item.placeName;
    const status = effectiveStoryCommitmentStatus(item, now);
    const promptOpen = isStoryPromptWindowOpen(item, now);
    const untilLabel = storyMonthLabel(item.until);
    const prompt =
      status === 'active' && promptOpen
        ? fillTemplate(item.promptTemplate, {
            chapter: item.chapterTitle,
            choice: item.choiceLabel,
            buyer: npcName,
            npc: npcName,
            place: placeName,
            until: untilLabel,
          })
        : null;
    return {
      id: item.id,
      chapterId: item.chapterId,
      chapterTitle: item.chapterTitle,
      choiceId: item.choiceId,
      choiceLabel: item.choiceLabel,
      kind: item.kind,
      status,
      npcId: item.npcId,
      npcName,
      npcRole,
      placeId: item.placeId,
      placeName,
      orderKind: item.orderKind,
      createdAt: { ...item.createdAt },
      until: { ...item.until },
      untilLabel,
      closedAt: item.closedAt ? { ...item.closedAt } : null,
      closedBy: item.closedBy ? { ...item.closedBy } : null,
      promptOpen,
      prompt,
      canAskSupply:
        item.kind === 'ask_supply' &&
        status === 'active' &&
        promptOpen &&
        !npcIsKnownDead(state, item.npcId),
      requiresCashSettlement: item.kind === 'cash_only' && item.status === 'active',
    };
  });

  return { rules, ledgerStatus, ledgerIssue, choices, commitments };
}

/** 一条可展示的后续对象（真实买家/地点/期限，文本来自内容表占位符）。 */
export interface StoryFollowUp {
  commitmentId: string;
  kind: StoryCommitmentKind;
  chapterId: string;
  chapterTitle: string;
  choiceId: string;
  choiceLabel: string;
  npcId: string;
  npcName: string;
  npcRole: string | null;
  placeId: string;
  placeName: string;
  until: StoryMonth;
  untilLabel: string;
  text: string;
  canAskSupply: boolean;
  requiresCashSettlement: boolean;
}

/**
 * 当前可提醒的后续对象：承诺仍 active、提示窗口未过、且确实还能履行
 * （守约→可问供需；私留→须现结）。只读。
 */
export function storyFollowUps(
  state: GameState,
  content: Readonly<Record<string, unknown>>,
): StoryFollowUp[] {
  const view = storyLedgerView(state, content);
  return view.commitments
    .filter(
      (item) =>
        item.status === 'active' &&
        item.prompt !== null &&
        (item.canAskSupply || item.requiresCashSettlement),
    )
    .map((item) => ({
      commitmentId: item.id,
      kind: item.kind,
      chapterId: item.chapterId,
      chapterTitle: item.chapterTitle,
      choiceId: item.choiceId,
      choiceLabel: item.choiceLabel,
      npcId: item.npcId,
      npcName: item.npcName,
      npcRole: item.npcRole,
      placeId: item.placeId,
      placeName: item.placeName,
      until: { ...item.until },
      untilLabel: item.untilLabel,
      text: item.prompt ?? '',
      canAskSupply: item.canAskSupply,
      requiresCashSettlement: item.requiresCashSettlement,
    }));
}
