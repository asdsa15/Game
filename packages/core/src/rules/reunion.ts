import { arr, rec } from './base.ts';
import { worldLedgerView } from './world-ledger.ts';

/**
 * 熟人再遇（v1.2 C2 首批 4 段，纯展示批）。
 *
 * 平时不花哨，只在**真实发生过前情**时浮现：每条再遇都绑一个真实 NPC 与一类
 * 因果簿事实（供药交易 / 赴约相助 / 失约错过 / 大比交手 / 道别离散）。
 * 零 RNG、零新存档字段、零新命令；没有对应事实就没有这段再遇，绝不替玩家编交情。
 */

export type ReunionKind = 'aid' | 'broken' | 'competition' | 'parting' | 'trade';

export interface ReunionRow {
  id: string;
  npcId: string;
  kind: ReunionKind;
  requires: ReunionKind;
  text: string;
  /** 叙事场景图键（D3 补图，可选）：仅部分段位配图。 */
  art?: string;
}

export interface ReunionView {
  id: string;
  npcId: string;
  npcName: string;
  kind: ReunionKind;
  text: string;
  art?: string;
}

const KINDS: ReunionKind[] = ['aid', 'broken', 'competition', 'parting', 'trade'];

function npcNameOf(content: Readonly<Record<string, unknown>>, id: string): string {
  const pools = [content.NPC_POOL, content.NPC_EXT];
  for (const pool of pools) {
    const row = arr(pool)
      .map(rec)
      .find((item) => item.id === id);
    if (row) return String(row.name ?? id);
  }
  return id;
}

export function reunionStoryRows(content: Readonly<Record<string, unknown>>): ReunionRow[] {
  return arr(content.REUNION_STORIES).flatMap((value): ReunionRow[] => {
    const row = rec(value);
    if (typeof row.id !== 'string' || typeof row.npcId !== 'string' || !row.npcId) return [];
    if (typeof row.text !== 'string' || !row.text) return [];
    const kind = KINDS.includes(row.kind as ReunionKind) ? (row.kind as ReunionKind) : 'trade';
    const requires = KINDS.includes(row.requires as ReunionKind)
      ? (row.requires as ReunionKind)
      : kind;
    return [
      {
        id: row.id,
        npcId: row.npcId,
        kind,
        requires,
        text: row.text,
        ...(typeof row.art === 'string' && row.art ? { art: row.art } : {}),
      },
    ];
  });
}

/** 因果簿里属于玩家与某位人物之间、真实发生过的事实集合（键：`需要类型:npcId`）。 */
export function reunionFacts(view: Record<string, unknown>): Set<string> {
  const facts = new Set<string>();
  for (const entry of worldLedgerView(view).detail) {
    const actors = (entry.actorIds ?? []).filter((id) => id && id !== 'self');
    const data = rec(entry.data);
    if (entry.kind === 'supply_filled_by_player' || entry.kind === 'supply_deliver') {
      for (const actor of actors) facts.add(`trade:${actor}`);
      continue;
    }
    if (entry.kind === 'story' && actors.length === 1) {
      const actor = actors[0]!;
      const branch = String(data.branchId ?? '');
      const storyId = String(data.storyId ?? '');
      if (
        branch === 'meet_win' ||
        branch === 'meet_lose' ||
        branch === 'meet_retry_win' ||
        branch === 'meet_retry_lose'
      ) {
        facts.add(`competition:${actor}`);
        continue;
      }
      if (['go', 'rush', 'fate'].includes(branch) && storyId) {
        facts.add(`aid:${actor}`);
        continue;
      }
      if (['skip', 'expired', 'aborted', 'miss'].includes(branch)) {
        facts.add(`broken:${actor}`);
      }
      continue;
    }
    if (entry.kind === 'letter_expired' || entry.kind === 'npc_fallen') {
      for (const actor of actors) facts.add(`parting:${actor}`);
    }
  }
  return facts;
}

/** 只读再遇视图：仅返回有真实前情支撑的条目；无记录时返回空数组。 */
export function reunionView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): ReunionView[] {
  const facts = reunionFacts(view);
  const out: ReunionView[] = [];
  for (const row of reunionStoryRows(content)) {
    if (!facts.has(`${row.requires}:${row.npcId}`)) continue;
    out.push({
      id: row.id,
      npcId: row.npcId,
      npcName: npcNameOf(content, row.npcId),
      kind: row.kind,
      text: row.text,
      ...(row.art ? { art: row.art } : {}),
    });
  }
  return out;
}
