import type { CmdCtx } from '../engine/ctx.ts';
import { requireCodex } from '../state/codex.ts';

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export interface CodexGroup {
  groupId: string;
  name: string;
  kind: 'turn' | 'daotong';
  members: Array<string | { id: string }>;
  pointPer: number;
  bonus: { kind: string; pct?: number; value?: number };
}

export interface CodexGroupView extends CodexGroup {
  seen: number;
  total: number;
  complete: boolean;
}

export function codexGroups(ctx: CmdCtx): CodexGroup[] {
  const value = ctx.c.CODEX;
  return Array.isArray(value) ? (value as CodexGroup[]) : [];
}

function memberId(member: string | { id: string }): string {
  return typeof member === 'string' ? member : member.id;
}

function bonusKind(kind: string): 'power' | 'craft' | 'life' {
  if (kind === 'life' || kind === 'life_max' || kind === 'lifespan') return 'life';
  if (kind === 'craft' || kind === 'craft_speed' || kind === 'insight') return 'craft';
  return 'power';
}

function bonusPct(bonus: CodexGroup['bonus']): number {
  if (typeof bonus.pct === 'number') return Math.max(0, bonus.pct);
  const value = Math.max(0, num(bonus.value));
  return value > 1 ? value / 100 : value;
}

export function recordCodexSeen(ctx: CmdCtx, id: string, count = 1): void {
  if (!id || !(count > 0)) return;
  const state = requireCodex(ctx.s);
  state.seen[id] = num(state.seen[id]) + Math.trunc(count);
  ctx.s.domains.codex = state;
}

export function codexGroupViews(ctx: CmdCtx): CodexGroupView[] {
  const seen = requireCodex(ctx.s).seen;
  return codexGroups(ctx).map((group) => {
    const total = group.members.length;
    const seenCount = group.members.filter((member) => num(seen[memberId(member)]) > 0).length;
    return { ...group, seen: seenCount, total, complete: total > 0 && seenCount === total };
  });
}

export function resonanceBonus(ctx: CmdCtx): { power: number; craft: number; life: number } {
  const bonus = { power: 0, craft: 0, life: 0 };
  for (const group of codexGroupViews(ctx)) {
    if (!group.complete) continue;
    bonus[bonusKind(group.bonus.kind)] += bonusPct(group.bonus);
  }
  const total = bonus.power + bonus.craft + bonus.life;
  if (total > 0.3) {
    const scale = 0.3 / total;
    bonus.power *= scale;
    bonus.craft *= scale;
    bonus.life *= scale;
  }
  return bonus;
}

export function codexStateView(ctx: CmdCtx): {
  groups: CodexGroupView[];
  resonancePct: number;
} {
  const bonus = resonanceBonus(ctx);
  return {
    groups: codexGroupViews(ctx),
    resonancePct: bonus.power + bonus.craft + bonus.life,
  };
}
