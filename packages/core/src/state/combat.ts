import { z } from 'zod';
import { CoreError } from '../errors.ts';
import type { GameState } from './types.ts';

/** 战斗态保留旧字段名，额外字段由 catchall 容纳，避免迁移丢扩展状态。 */
export const CombatStateSchema = z
  .object({
    foe: z.record(z.string(), z.unknown()).nullable().optional(),
    round: z.number().int().nonnegative().optional(),
    foeIntent: z.record(z.string(), z.unknown()).nullable().optional(),
    stance: z.string().nullable().optional(),
    stanceUsed: z.record(z.string(), z.unknown()).optional(),
    shiLayers: z.number().int().nonnegative().optional(),
  })
  .catchall(z.unknown());

export type CombatState = z.infer<typeof CombatStateSchema>;

export interface FoeState {
  name: string;
  rank: number;
  power: number;
  hp: number;
  hpMax: number;
  trait: string;
  style: string;
  el?: string | null;
  [key: string]: unknown;
}

export interface IntentState {
  id?: string;
  name: string;
  type: string;
  mul?: number;
  hits?: number;
  v?: number;
  effects?: EffectState[];
  intent?: string;
  srcId?: string;
  [key: string]: unknown;
}

export interface EffectState {
  type: string;
  turns?: number;
  mul?: number;
  pct?: number;
  v?: number;
  interrupt?: boolean;
  [key: string]: unknown;
}

export function requireCombat(state: GameState): CombatState {
  const value = state.domains.combat;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CoreError('COMMAND_PRECONDITION', '当前状态没有战斗域');
  }
  const domain = value as Record<string, unknown>;
  const combat = domain.combat;
  if (!combat || typeof combat !== 'object' || Array.isArray(combat)) {
    throw new CoreError('COMMAND_PRECONDITION', '当前不在战斗中');
  }
  CombatStateSchema.parse(combat);
  return combat as CombatState;
}

export function combatDomain(state: GameState): Record<string, unknown> {
  const value = state.domains.combat;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CoreError('COMMAND_PRECONDITION', '当前状态没有战斗域');
  }
  return value as Record<string, unknown>;
}
