import { z } from 'zod';
import { isDomainRecord } from './domains.ts';
import type { GameMeta, GameState } from './types.ts';

/**
 * C1「版本与承诺」：规则版本标记 + 选择账本 + 承诺状态。
 *
 * 只落在既有的松散 `domains.meta` 域（`storyRules` / `storyLedger` 两个顶层键），
 * 不改 `GameMetaSchema`、不改 `SaveEnvelopeV2`、不改 `GameEvent`。
 *
 * - `storyRules` 只在 `createGame` 写入（新局 = v2）。旧档没有该标记一律按 legacy 处理：
 *   不补造前史、不写账本、不产生新规则下的承诺/特权。
 * - `storyLedger` 只由 v2 局的收束/结算写入；条目只追加、不回改，时间一律取
 *   `state.meta` 的 turn/year/month/xun（不读 Date.now，保证重放确定）。
 * - 本文件全部为纯数据/纯函数，不读 ctx、不写日志、不碰随机与时钟。
 */

export const STORY_RULES_LEGACY = 1;
export const STORY_RULES_VERSION = 2;
export const STORY_LEDGER_VERSION = 1;
export const STORY_COMMITMENT_KINDS = ['ask_supply', 'cash_only'] as const;

/** `domains.meta.storyRules`：规则版本标记。 */
export const StoryRulesMarkerSchema = z.object({
  version: z.number().int().positive(),
});
export type StoryRulesMarker = z.infer<typeof StoryRulesMarkerSchema>;

/** 账本里记录的真实时间，取自状态 meta（turn + 年/月/旬）。 */
export const StoryLedgerTimeSchema = z.object({
  turn: z.number().int().nonnegative(),
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
  xun: z.number().int().min(0).max(2),
});
export type StoryLedgerTime = z.infer<typeof StoryLedgerTimeSchema>;

/** 年月（无旬），用于期限。 */
export const StoryMonthSchema = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12),
});
export type StoryMonth = z.infer<typeof StoryMonthSchema>;

/** 一次选择实际结算的净增量（不是内容表标称值）。 */
export const StoryDeltasSchema = z.object({
  stones: z.number().int(),
  merit: z.number().int(),
  karma: z.number().int(),
  insightXp: z.number().int(),
});
export type StoryDeltas = z.infer<typeof StoryDeltasSchema>;

export const StoryCommitmentKindSchema = z.enum(STORY_COMMITMENT_KINDS);
export type StoryCommitmentKind = z.infer<typeof StoryCommitmentKindSchema>;

export const StoryCommitmentStoredStatusSchema = z.enum(['active', 'used', 'settled']);
export type StoryCommitmentStoredStatus = z.infer<typeof StoryCommitmentStoredStatusSchema>;
/** 查询态：在存储态之外多一个由期限推导出的 `expired`（不写回状态）。 */
export type StoryCommitmentStatus = StoryCommitmentStoredStatus | 'expired';

/** 承诺如何了结的证据（来自真实命令，不是推测）。 */
export const StoryCommitmentCloseSchema = z.object({
  kind: z.string().min(1),
  slotId: z.string().optional(),
  batch: z.number().int().nonnegative().optional(),
  reward: z.number().int().nonnegative().optional(),
});
export type StoryCommitmentClose = z.infer<typeof StoryCommitmentCloseSchema>;

/** 不可变选择事实：一个章节只记一次。 */
export const StoryChoiceEntrySchema = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  chapterTitle: z.string(),
  choiceId: z.string().min(1),
  choiceLabel: z.string(),
  at: StoryLedgerTimeSchema,
  deltas: StoryDeltasSchema,
});
export type StoryChoiceEntry = z.infer<typeof StoryChoiceEntrySchema>;

/** 选择带来的可查询后果（守约/私留 → 后续对象）。 */
export const StoryCommitmentSchema = z.object({
  id: z.string().min(1),
  chapterId: z.string().min(1),
  chapterTitle: z.string(),
  choiceId: z.string().min(1),
  choiceLabel: z.string(),
  kind: StoryCommitmentKindSchema,
  npcId: z.string().min(1),
  npcName: z.string(),
  placeId: z.string().min(1),
  placeName: z.string(),
  orderKind: z.string().nullable(),
  createdAt: StoryLedgerTimeSchema,
  /** 提示/优先权的期限（含当月）；cash_only 的现结条件不随期限失效。 */
  until: StoryMonthSchema,
  status: StoryCommitmentStoredStatusSchema,
  closedAt: StoryLedgerTimeSchema.nullable(),
  closedBy: StoryCommitmentCloseSchema.nullable(),
  promptTemplate: z.string(),
});
export type StoryCommitment = z.infer<typeof StoryCommitmentSchema>;

export const StoryLedgerSchema = z.object({
  version: z.literal(STORY_LEDGER_VERSION),
  choices: z.array(StoryChoiceEntrySchema),
  commitments: z.array(StoryCommitmentSchema),
});
export type StoryLedger = z.infer<typeof StoryLedgerSchema>;

export type StoryRulesMode = 'legacy' | 'v2' | 'unsupported';

export interface StoryRulesInfo {
  version: number;
  mode: StoryRulesMode;
}

/** 账本原块的可读状态：absent=还没记过；recorded=正常；corrupt/unsupported=不可读、不可覆盖。 */
export type StoryLedgerReadStatus = 'absent' | 'recorded' | 'corrupt' | 'unsupported';

/**
 * `readStoryLedger` 的显式结果。损坏或版本高于本内核时绝不返回空账本冒充“没有记录”：
 * 调用方必须看到 `ok:false`，并保留 `domains.meta.storyLedger` 原块。
 */
export type StoryLedgerRead =
  | { ok: true; status: 'absent' | 'recorded'; ledger: StoryLedger }
  | { ok: false; status: 'corrupt' | 'unsupported'; issue: string };

export function emptyStoryLedger(): StoryLedger {
  return { version: STORY_LEDGER_VERSION, choices: [], commitments: [] };
}

function metaDomain(state: GameState): Record<string, unknown> {
  return isDomainRecord(state.domains.meta) ? state.domains.meta : {};
}

/** 规则版本：缺标记 = legacy；v2 = 新规则；其它正整数 = 本内核不认识（不当作 v2）。 */
export function storyRulesInfo(state: GameState): StoryRulesInfo {
  const raw = metaDomain(state).storyRules;
  if (raw === undefined) return { version: STORY_RULES_LEGACY, mode: 'legacy' };
  const parsed = StoryRulesMarkerSchema.safeParse(raw);
  if (!parsed.success) return { version: 0, mode: 'unsupported' };
  return parsed.data.version === STORY_RULES_VERSION
    ? { version: STORY_RULES_VERSION, mode: 'v2' }
    : { version: parsed.data.version, mode: 'unsupported' };
}

/**
 * 纯只读，不修改 state。
 * - 没有账本 → `ok:true, status:'absent'` + 空账本（只表示“还没记过”）；
 * - 合法账本 → `ok:true, status:'recorded'`；
 * - 版本高于本内核 → `ok:false, status:'unsupported'`（不按 v1 解读）；
 * - 形状不合法/版本非正整数 → `ok:false, status:'corrupt'`。
 */
export function readStoryLedger(state: GameState): StoryLedgerRead {
  const raw = metaDomain(state).storyLedger;
  if (raw === undefined) return { ok: true, status: 'absent', ledger: emptyStoryLedger() };
  if (!isDomainRecord(raw)) {
    return { ok: false, status: 'corrupt', issue: 'domains.meta.storyLedger 不是对象' };
  }
  const version = raw.version;
  if (typeof version === 'number' && Number.isInteger(version) && version > STORY_LEDGER_VERSION) {
    return {
      ok: false,
      status: 'unsupported',
      issue: `账本版本 ${version} 高于本内核支持的 ${STORY_LEDGER_VERSION}`,
    };
  }
  const parsed = StoryLedgerSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    return { ok: false, status: 'corrupt', issue: `domains.meta.storyLedger 不合法（${detail}）` };
  }
  return { ok: true, status: 'recorded', ledger: parsed.data };
}

/**
 * 写入账本（仅规则层在 v2 局调用）。
 *
 * 现有 `domains.meta.storyLedger` 损坏或版本高于本内核时**拒绝写回**并返回 false：
 * 原块原样保留，绝不拿空账本/新账本覆盖证据。传入的账本不合法时同样拒绝。
 */
export function writeStoryLedger(state: GameState, ledger: StoryLedger): boolean {
  if (!readStoryLedger(state).ok) return false;
  const parsed = StoryLedgerSchema.safeParse(ledger);
  if (!parsed.success) return false;
  const meta = isDomainRecord(state.domains.meta) ? state.domains.meta : (state.domains.meta = {});
  meta.storyLedger = parsed.data;
  return true;
}

export function storyTimeOf(
  meta: Pick<GameMeta, 'turn' | 'year' | 'month' | 'xun'>,
): StoryLedgerTime {
  return { turn: meta.turn, year: meta.year, month: meta.month, xun: meta.xun };
}

export function storyMonthIndex(at: { year: number; month: number }): number {
  return at.year * 12 + (at.month - 1);
}

/** 期限截止月：从结算当月算起共 `months` 个月（含当月）。 */
export function addStoryMonths(at: { year: number; month: number }, months: number): StoryMonth {
  const span = Math.max(1, Math.trunc(months));
  const index = storyMonthIndex(at) + span - 1;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** 当前年月是否已越过期限（当年当月仍算在期限内）。 */
export function isStoryMonthPast(now: { year: number; month: number }, until: StoryMonth): boolean {
  return storyMonthIndex(now) > storyMonthIndex(until);
}

export function storyMonthLabel(until: StoryMonth): string {
  return `${until.year}年${until.month}月`;
}

/** 提示/优先权的窗口：过了期限就不再提醒（不代表欠账消失）。 */
export function isStoryPromptWindowOpen(
  commitment: Pick<StoryCommitment, 'until'>,
  now: { year: number; month: number },
): boolean {
  return !isStoryMonthPast(now, commitment.until);
}

/** 查询态推导，不写回：ask_supply 过期限 → expired；cash_only 的条件不随时间消失。 */
export function effectiveStoryCommitmentStatus(
  commitment: Pick<StoryCommitment, 'status' | 'kind' | 'until'>,
  now: { year: number; month: number },
): StoryCommitmentStatus {
  if (commitment.status !== 'active') return commitment.status;
  if (commitment.kind === 'ask_supply' && isStoryMonthPast(now, commitment.until)) return 'expired';
  return 'active';
}
