import { arr, n, rec } from './base.ts';
import { readLedger, worldLedgerView } from './world-ledger.ts';

/**
 * 恩怨簿只读模型（F1，纯展示批）。
 *
 * 零 RNG、零新存档字段、零新命令；**不虚构任何未发生的边**：
 * 节点只来自 `npcs`（已结识），边只来自 `worldLedger` 里真实发生过的因果明细
 * （供药成交 / 大比交手 / 生辰赴约或失约）。数据缺失时返回空图，由 UI 显示「暂无往来」。
 */

export interface LedgerGraphNode {
  id: string;
  name: string;
  role: string;
  alive: boolean;
  memorial: boolean;
  fav: number;
  artKey: string | null;
}

export interface LedgerGraphEdge {
  id: string;
  from: string;
  to: string;
  kind: 'trade' | 'aid' | 'broken' | 'competition' | 'meet';
  label: string;
  count: number;
  lastYear: number;
  lastMonth: number;
  summary: string;
}

export interface LedgerGraphView {
  self: { id: 'self'; name: string };
  nodes: LedgerGraphNode[];
  edges: LedgerGraphEdge[];
  empty: boolean;
}

const KIND_LABEL: Record<LedgerGraphEdge['kind'], string> = {
  trade: '供药成交',
  aid: '相助',
  broken: '失约',
  competition: '大比交手',
  meet: '往来',
};

function npcRows(content: Readonly<Record<string, unknown>>): Record<string, unknown>[] {
  return [...arr(content.NPC_POOL), ...arr(content.NPC_EXT)].map(rec);
}

function edgeKindOf(kind: string, branchId: string, favDelta: number): LedgerGraphEdge['kind'] {
  if (kind === 'supply_filled') return 'trade';
  if (kind === 'sect_meet') return 'competition';
  if (
    branchId === 'meet_win' ||
    branchId === 'meet_lose' ||
    branchId === 'meet_retry_win' ||
    branchId === 'meet_retry_lose'
  ) {
    return 'competition';
  }
  if (branchId === 'go' || branchId === 'rush' || branchId === 'fate') return 'aid';
  if (
    branchId === 'skip' ||
    branchId === 'expired' ||
    branchId === 'aborted' ||
    branchId === 'miss'
  ) {
    return 'broken';
  }
  if (favDelta > 0) return 'aid';
  if (favDelta < 0) return 'broken';
  return 'meet';
}

function nodeName(
  content: Readonly<Record<string, unknown>>,
  id: string,
  saved: Record<string, unknown>,
): { name: string; role: string; artKey: string | null } {
  const row = npcRows(content).find((item) => item.id === id);
  const art = typeof row?.art === 'string' && row.art ? row.art : null;
  return {
    name: String(saved.name ?? row?.name ?? id),
    role: String(row?.role ?? saved.role ?? '故人'),
    artKey: art,
  };
}

export function ledgerGraphView(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): LedgerGraphView {
  const npcs = rec(view.npcs);
  const ledger = readLedger(view);
  const nodes: LedgerGraphNode[] = [];
  const seen = new Set<string>();
  const addNode = (id: string, saved: Record<string, unknown>, known: boolean): void => {
    if (!id || seen.has(id)) return;
    const identity = nodeName(content, id, saved);
    const fallen = saved.alive === false || rec(saved.life).state === 'fallen';
    // 因果簿里出现过的人也算节点（世界真实人物），只是未必已结识（fav 为 0）。
    if (!known && !identity.artKey && !identity.role) return;
    seen.add(id);
    nodes.push({
      id,
      name: identity.name,
      role: identity.role,
      alive: !fallen,
      memorial: fallen,
      fav: n(saved.fav),
      artKey: identity.artKey,
    });
  };
  for (const [id, value] of Object.entries(npcs)) {
    const saved = rec(value);
    if (saved.met !== true) continue;
    addNode(id, saved, true);
  }
  for (const entry of ledger.detail) {
    for (const id of entry.actorIds ?? []) {
      addNode(id, rec(npcs[id]), false);
    }
    for (const id of arr(rec(entry.data).roster).map(String)) {
      addNode(id, rec(npcs[id]), false);
    }
  }
  nodes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const edges: LedgerGraphEdge[] = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const pushEdge = (
    from: string,
    to: string,
    kind: LedgerGraphEdge['kind'],
    entry: { year: number; month: number; summary: string; id: string },
  ): void => {
    if (!from || !to || from === to) return;
    const existing = edges.find(
      (edge) => edge.from === from && edge.to === to && edge.kind === kind,
    );
    if (existing) {
      existing.count += 1;
      if (
        entry.year > existing.lastYear ||
        (entry.year === existing.lastYear && entry.month >= existing.lastMonth)
      ) {
        existing.lastYear = entry.year;
        existing.lastMonth = entry.month;
        existing.summary = entry.summary;
      }
      return;
    }
    edges.push({
      id: `${from}__${to}__${kind}`,
      from,
      to,
      kind,
      label: KIND_LABEL[kind],
      count: 1,
      lastYear: entry.year,
      lastMonth: entry.month,
      summary: entry.summary,
    });
  };

  for (const entry of ledger.detail) {
    const actors = entry.actorIds ?? [];
    const data = rec(entry.data);
    if (entry.kind === 'sect_meet' && actors.length) {
      const champion = actors[0]!;
      const roster = arr(data.roster).map(String);
      for (const rival of roster) {
        if (rival === champion) continue;
        pushEdge(champion, rival, 'competition', {
          year: entry.year,
          month: entry.month,
          summary: entry.summary,
          id: entry.id,
        });
      }
      continue;
    }
    if (actors.length >= 2) {
      pushEdge(actors[0]!, actors[1]!, edgeKindOf(entry.kind, '', 0), {
        year: entry.year,
        month: entry.month,
        summary: entry.summary,
        id: entry.id,
      });
      continue;
    }
    if (entry.kind === 'story' && actors.length === 1) {
      const actor = actors[0]!;
      if (!byId.has(actor)) continue;
      const favDelta = n(rec(data.deltas).fav);
      const kind = edgeKindOf(entry.kind, String(data.branchId ?? ''), favDelta);
      pushEdge(actor, 'self', kind, {
        year: entry.year,
        month: entry.month,
        summary: entry.summary,
        id: entry.id,
      });
    }
  }

  edges.sort(
    (a, b) => b.lastYear - a.lastYear || b.lastMonth - a.lastMonth || (a.id < b.id ? -1 : 1),
  );
  return {
    self: { id: 'self', name: '你' },
    nodes,
    edges,
    empty: nodes.length === 0 && edges.length === 0,
  };
}

/** 单条边/节点的真实往来记录（供浮层回看，只读明细窗口与摘要）。 */
export function ledgerEntriesForActor(
  view: Record<string, unknown>,
  actorId: string,
): { year: number; month: number; summary: string; kind: string }[] {
  const ledger = worldLedgerView(view);
  const rows: { year: number; month: number; summary: string; kind: string }[] = [];
  for (const entry of ledger.detail) {
    const hit =
      entry.actorIds?.includes(actorId) ||
      (actorId === 'self' && (entry.kind === 'story' || entry.kind === 'sect_meet'));
    if (hit)
      rows.push({ year: entry.year, month: entry.month, summary: entry.summary, kind: entry.kind });
  }
  return rows.reverse();
}
