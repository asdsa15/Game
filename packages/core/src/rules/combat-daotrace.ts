import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState } from '../state/combat.ts';
import { requireCultivate } from '../state/cultivate.ts';
import { skillSpec } from './combat-model.ts';
import { gainCombatDaotraceTracked } from './daotrace.ts';
import { table } from './cultivate.ts';

export function skillDaotong(ctx: CmdCtx, name: string): string | null {
  const skill = skillSpec(ctx, name);
  if (skill?.fromGongfa) {
    const gongfaId = String(skill.id).replace(/^fa:/, '');
    const groups = table<Record<string, string[]>>(ctx, 'DAOTONG');
    const group = Object.keys(groups).find((id) => groups[id]?.includes(gongfaId));
    if (group) return group;
  }
  return requireCultivate(ctx.s).daotong;
}

export function gainSkillDaotrace(ctx: CmdCtx, combat: CombatState, name: string): number {
  const id = skillDaotong(ctx, name);
  return id ? gainCombatDaotraceTracked(ctx, combat, id) : 0;
}
