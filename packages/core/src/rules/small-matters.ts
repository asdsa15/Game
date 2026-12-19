import type { CmdCtx } from '../engine/ctx.ts';
import { gameView } from '../state/view.ts';
import { arr, log, n, notice, num, rec } from './base.ts';
import { bodySpecById, readBodyRootState } from './body-root.ts';
import { orthodoxyView } from './orthodoxy.ts';
import { warBeastOfView } from './timed.ts';
import { addMat } from './world.ts';
import { appendLedger } from './world-ledger.ts';

/**
 * 可选小事（v1.2 C2 首批 3 件）。
 *
 * 每件至少两种做法：至少一种无需战斗，并优先给随行灵兽 / 已成体质 / 已立道统
 * 留出专属捷径，普通做法永远可用。进度只记在 `meta.flags.smallMattersDone`（只加键），
 * 每件一年只结一次，奖励走真实灵石 / 功德 / 材料 / 好感，不虚构人物或物品。
 * 文本与参数全部来自 `SMALL_MATTERS` 内容表；规则层只做校验与结算。
 */

export type SmallMatterRequires = 'none' | 'beast' | 'body' | 'orthodoxy';

export interface SmallMatterItem {
  id: string;
  count: number;
}

export interface SmallMatterOption {
  id: string;
  label: string;
  hint?: string;
  requires: SmallMatterRequires;
  stones: number;
  merit: number;
  karma?: number;
  favor: number;
  items: SmallMatterItem[];
  result: string;
}

export interface SmallMatterRow {
  id: string;
  place: string;
  npcId: string;
  title: string;
  desc: string;
  /** 叙事场景图键（D3 补图，可选）：仅部分小事配图。 */
  art?: string;
  options: SmallMatterOption[];
}

export interface SmallMatterOptionView {
  id: string;
  label: string;
  hint: string;
  requires: SmallMatterRequires;
  available: boolean;
  reason: string;
  stones: number;
  merit: number;
  favor: number;
  items: SmallMatterItem[];
}

export interface SmallMatterView {
  id: string;
  place: string;
  title: string;
  desc: string;
  art?: string;
  done: boolean;
  options: SmallMatterOptionView[];
}

function cleanRequires(value: unknown): SmallMatterRequires {
  return value === 'beast' || value === 'body' || value === 'orthodoxy' ? value : 'none';
}

export function smallMatterRows(content: Readonly<Record<string, unknown>>): SmallMatterRow[] {
  return arr(content.SMALL_MATTERS).flatMap((value): SmallMatterRow[] => {
    const row = rec(value);
    if (typeof row.id !== 'string' || !row.id || typeof row.place !== 'string') return [];
    const options = arr(row.options).flatMap((raw): SmallMatterOption[] => {
      const item = rec(raw);
      if (typeof item.id !== 'string' || typeof item.result !== 'string') return [];
      const items = arr(item.items).flatMap((entry): SmallMatterItem[] => {
        const it = rec(entry);
        if (typeof it.id !== 'string' || !it.id) return [];
        return [{ id: it.id, count: Math.max(1, Math.trunc(num(it.count, 1))) }];
      });
      return [
        {
          id: item.id,
          label: String(item.label ?? item.id),
          ...(typeof item.hint === 'string' && item.hint ? { hint: item.hint } : {}),
          requires: cleanRequires(item.requires),
          stones: num(item.stones),
          merit: num(item.merit),
          ...(item.karma !== undefined ? { karma: num(item.karma) } : {}),
          favor: num(item.favor),
          items,
          result: item.result,
        },
      ];
    });
    return [
      {
        id: row.id,
        place: row.place,
        npcId: typeof row.npcId === 'string' ? row.npcId : '',
        title: String(row.title ?? row.id),
        desc: String(row.desc ?? ''),
        ...(typeof row.art === 'string' && row.art ? { art: row.art } : {}),
        options,
      },
    ];
  });
}

function doneMap(view: Record<string, unknown>): Record<string, number> {
  const raw = rec(rec(view.flags).smallMattersDone);
  const out: Record<string, number> = {};
  for (const [id, year] of Object.entries(raw)) {
    if (typeof year === 'number' && Number.isFinite(year)) out[id] = year;
  }
  return out;
}

function requirementState(
  view: Record<string, unknown>,
  requires: SmallMatterRequires,
): { ok: boolean; reason: string } {
  if (requires === 'beast') {
    return warBeastOfView(view) ? { ok: true, reason: '' } : { ok: false, reason: '需随行灵兽' };
  }
  if (requires === 'body') {
    const spec = bodySpecById(readBodyRootState(view).activeBodyId);
    return spec ? { ok: true, reason: '' } : { ok: false, reason: '需已成体质' };
  }
  if (requires === 'orthodoxy') {
    return orthodoxyView(view).status !== 'none'
      ? { ok: true, reason: '' }
      : { ok: false, reason: '需已立道统' };
  }
  return { ok: true, reason: '' };
}

/** 某地点当前可做的小事（纯只读，按内容表顺序）。 */
export function smallMattersFor(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
  place: string,
): SmallMatterView[] {
  if (!place) return [];
  const done = doneMap(view);
  const year = n(view.year);
  return smallMatterRows(content)
    .filter((row) => row.place === place)
    .map((row) => {
      const isDone = done[row.id] === year;
      return {
        id: row.id,
        place: row.place,
        title: row.title,
        desc: row.desc,
        ...(row.art ? { art: row.art } : {}),
        done: isDone,
        options: row.options.map((option) => {
          const gate = requirementState(view, option.requires);
          const available = !isDone && gate.ok;
          return {
            id: option.id,
            label: option.label,
            hint: option.hint ?? '',
            requires: option.requires,
            available,
            reason: isDone ? '今年此事已了' : gate.reason,
            stones: option.stones,
            merit: option.merit,
            favor: option.favor,
            items: option.items,
          };
        }),
      };
    });
}

/** 做一件小事：校验要求 → 结算真实收益 → 记本年已了 + 因果簿。 */
export function resolveSmallMatter(ctx: CmdCtx, id: string, optionId: string): boolean {
  const view = gameView(ctx.s);
  const row = smallMatterRows(ctx.c).find((item) => item.id === id);
  if (!row) {
    notice(ctx, '这里没有这件小事');
    return false;
  }
  const option = row.options.find((item) => item.id === optionId);
  if (!option) {
    notice(ctx, '没有这种做法');
    return false;
  }
  const done = doneMap(view);
  if (done[id] === ctx.s.meta.year) {
    notice(ctx, '今年此事已了');
    return false;
  }
  const gate = requirementState(view, option.requires);
  if (!gate.ok) {
    notice(ctx, gate.reason);
    return false;
  }
  if (option.stones !== 0) {
    const stones = n(view.stones) + option.stones;
    if (stones < 0) {
      notice(ctx, `灵石不足（需 ${-option.stones}）`);
      return false;
    }
    view.stones = stones;
  }
  if (option.merit) view.merit = Math.max(0, num(view.merit) + option.merit);
  if (option.karma) view.karma = Math.max(0, num(view.karma) + option.karma);
  for (const item of option.items) addMat(ctx, item.id, item.count);
  if (row.npcId && option.favor) {
    const npcs = rec(view.npcs);
    const npc = rec(npcs[row.npcId]);
    if (npcs[row.npcId]) {
      npc.fav = Math.max(0, Math.min(120, num(npc.fav) + option.favor));
      npcs[row.npcId] = npc;
      view.npcs = npcs;
    }
  }
  const flags = rec(view.flags);
  flags.smallMattersDone = { ...done, [id]: ctx.s.meta.year };
  view.flags = flags;
  appendLedger(ctx, {
    id: `ledger:small:${id}:${ctx.s.meta.year}`,
    kind: 'small_matter',
    ...(row.npcId ? { actorIds: [row.npcId] } : {}),
    summary: `${row.title}：${option.result}`,
    data: { matterId: id, optionId, stones: option.stones, merit: option.merit },
  });
  log(ctx, option.result, 'good', 'story');
  return true;
}
