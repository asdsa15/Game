/**
 * 委托（F19）：内容表 `QUESTS` 的只读进度派生与领取结算。
 *
 * 设计边界（写进方案，避免和"当前目标条"打架）：
 * - **目标条（deriveGoal）回答"现在最该做什么"**，是即时建议，随时会变；
 * - **委托回答"你接了哪几件事、做到哪一步"**，是玩家主动承接的清单，进度只增不减。
 * 两者都读同一份状态，但语义不重叠：不给 deriveGoal 加委托分支，也不让委托抢目标条的位置。
 *
 * 进度源**只读内核真实写入的字段**（realm / tally.kill / flags trial:* / tally.places / tally[键]），
 * 不为委托新造计数器——那样一旦某条链路忘了写，进度就永远不动，且没人能发现。
 * 领取状态记在 `domains.meta.goals`（既有字段，create 时就初始化为 []），**不改存档契约**。
 */
import type { CmdCtx } from '../engine/ctx.ts';
import type { GameState } from '../state/types.ts';
import { gameView } from '../state/view.ts';
import { table } from './base.ts';
import { addBag, addMat, addTalisman, ledger, log, n, rec, set, v, vn } from './world.ts';

type Row = Record<string, unknown>;

export interface QuestReward {
  kind: string;
  refId: string;
  count: number;
}

export interface QuestDefinition {
  id: string;
  name: string;
  kind: string;
  n: number;
  key: string;
  desc: string;
  text: string;
  giver: string;
  region: string;
  reward: QuestReward[];
  after: string;
}

/** 委托的四种进度源 + tally 计数键。 */
const PROGRESS_KINDS = new Set(['realm', 'kill', 'trial', 'place', 'tally']);

export interface QuestView {
  id: string;
  name: string;
  desc: string;
  text: string;
  giver: string;
  region: string;
  kind: string;
  /** 当前进度（已截断到需求值）。 */
  progress: number;
  /** 需求值。 */
  need: number;
  done: boolean;
  claimed: boolean;
  /** 进度百分比 0~100，供进度条直接用。 */
  percent: number;
  /** 领取后展示的结语；未领取为空。 */
  after: string;
}

export function questDefinitions(ctx: CmdCtx): QuestDefinition[] {
  return table<QuestDefinition[]>(ctx, 'QUESTS');
}

/** 已领取的委托 id（meta.goals 是既有字段，create 时就是 []）。 */
function claimedIds(view: Record<string, unknown>): Set<string> {
  const goals = view.goals;
  return new Set(Array.isArray(goals) ? goals.map((item) => String(item)) : []);
}

/**
 * 境界序号：`gameView` 是**扁平**的（xRealm / pillar 直接挂顶层），
 * 不是 `{ cultivate: { xRealm } }`——按嵌套路径读会永远拿到 0。
 */
function realmRank(view: Record<string, unknown>): number {
  const cultivate = rec(view.cultivate);
  return Math.max(0, n(view.xRealm, n(cultivate.xRealm)), n(view.pillar, n(cultivate.pillar)));
}

function clearedTrials(view: Record<string, unknown>): number {
  const flags = rec(view.flags);
  let count = 0;
  for (const [key, value] of Object.entries(flags)) {
    if (key.startsWith('trial:') && !key.startsWith('trial:star:') && value === true) count += 1;
  }
  return count;
}

function visitedPlaces(view: Record<string, unknown>): number {
  return Object.keys(rec(rec(view.tally).places)).length;
}

/** 进度只读既有字段；未知 kind 记 0（配置写错时表现为"永远做不到"，由内容校验提前拦住）。 */
export function questProgress(view: Record<string, unknown>, def: QuestDefinition): number {
  if (!PROGRESS_KINDS.has(def.kind)) return 0;
  if (def.kind === 'realm') return realmRank(view);
  if (def.kind === 'kill') return n(rec(view.tally).kill);
  if (def.kind === 'trial') return clearedTrials(view);
  if (def.kind === 'place') return visitedPlaces(view);
  return n(rec(view.tally)[def.key]);
}

/** 只读视图：前端直接读 state + content，不经 CmdCtx（对标 getTrialInfo）。 */
export function getQuestInfo(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): QuestView[] {
  const rows = Array.isArray(content.QUESTS) ? (content.QUESTS as QuestDefinition[]) : [];
  const view = gameView(state) as Record<string, unknown>;
  const claimed = claimedIds(view);
  return rows.map((def) => {
    const need = Math.max(1, n(def.n, 1));
    const raw = questProgress(view, def);
    const progress = Math.min(need, Math.max(0, raw));
    const done = progress >= need;
    const isClaimed = claimed.has(def.id);
    return {
      id: def.id,
      name: def.name,
      desc: def.desc,
      text: def.text,
      giver: def.giver,
      region: def.region,
      kind: def.kind,
      progress,
      need,
      done,
      claimed: isClaimed,
      percent: Math.round((progress / need) * 100),
      // 结语没写时给一句中性话术：领取后卡片不能突然变空。
      after: isClaimed ? def.after || `「${def.name}」已了。` : '',
    };
  });
}

/** 当前可领取的委托 id。 */
export function claimableQuests(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): string[] {
  return getQuestInfo(state, content)
    .filter((quest) => quest.done && !quest.claimed)
    .map((quest) => quest.id);
}

function grantRewards(ctx: CmdCtx, def: QuestDefinition): string[] {
  const lines: string[] = [];
  for (const reward of def.reward) {
    const count = Math.max(1, Math.trunc(reward.count));
    if (reward.kind === 'stones') {
      set(ctx, 'stones', vn(ctx, 'stones') + count);
      // 灵石入账与其它收入同一条链路，否则账目页会对不上。
      ledger(ctx, 'in', `委托·${def.name}`, count);
      lines.push(`灵石 +${count}`);
    } else if (reward.kind === 'material') {
      addMat(ctx, reward.refId, count);
      lines.push(`材料「${reward.refId}」×${count}`);
    } else if (reward.kind === 'pill') {
      addBag(ctx, reward.refId, count);
      lines.push(`丹药「${reward.refId}」×${count}`);
    } else if (reward.kind === 'talisman') {
      addTalisman(ctx, reward.refId, count);
      lines.push(`符箓「${reward.refId}」×${count}`);
    }
  }
  return lines;
}

/**
 * 领取一条委托。三个前置：存在、已完成、未领过。
 * 写回 `meta.goals`（既有字段）；奖励走既有 add* 链路，账目也照记。
 */
export function claimQuest(ctx: CmdCtx, id: string): string[] {
  const def = questDefinitions(ctx).find((row) => row.id === id);
  if (!def) throw new Error(`委托不存在：${id}`);
  const view = v(ctx);
  const claimed = claimedIds(view);
  if (claimed.has(id)) throw new Error(`「${def.name}」已领取`);
  const need = Math.max(1, n(def.n, 1));
  if (questProgress(view, def) < need) throw new Error(`「${def.name}」尚未完成`);
  const lines = grantRewards(ctx, def);
  claimed.add(id);
  set(ctx, 'goals', [...claimed]);
  log(ctx, `委托「${def.name}」已了：${lines.join('，') || '无实物'}。`, 'good', 'story');
  return lines;
}

/** 供外部（UI 提示、事件记录）复用：把一条委托的进度文本化。 */
export function questProgressText(view: Record<string, unknown>, def: QuestDefinition): string {
  const need = Math.max(1, n(def.n, 1));
  return `${Math.min(need, Math.max(0, questProgress(view, def)))}/${need}`;
}

export type { Row as QuestRow };
