import { z } from 'zod';
import { CoreError } from '../errors.ts';
import type { GameState } from './types.ts';

export const CombatOriginSchema = z.union([
  z
    .object({
      kind: z.literal('dungeon'),
      roomId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('trial'),
      trialId: z.string().min(1),
      boss: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('chain'),
      chainId: z.string().min(1),
      step: z.number().int().positive(),
    })
    .strict(),
  z.object({ kind: z.literal('shadow') }).strict(),
  z.object({ kind: z.literal('practice') }).strict(),
]);

export type CombatOrigin = z.infer<typeof CombatOriginSchema>;

export const FoeSchema = z
  .object({
    name: z.string(),
    rank: z.number().finite(),
    power: z.number().finite(),
    hp: z.number().finite(),
    hpMax: z.number().finite(),
    trait: z.string(),
    style: z.string(),
    el: z.string().nullable().optional(),
  })
  .catchall(z.unknown());

export type FoeState = z.infer<typeof FoeSchema>;

/** round 仅用于展示与旧接口；战斗规则统一读取 clock 时间戳。 */
export const CombatStateSchema = z
  .object({
    origin: CombatOriginSchema.optional(),
    practiceSnapshot: z.record(z.string(), z.unknown()).optional(),
    foe: FoeSchema.nullable().optional(),
    round: z.number().int().nonnegative().optional(),
    prevSkillName: z.string().nullable().optional(),
    prevSkillAt: z.number().int().nonnegative().optional(),
    lastGuardAt: z.number().int().nonnegative().optional(),
    lastPillId: z.string().nullable().optional(),
    lastPillAt: z.number().int().nonnegative().optional(),
    foeIntent: z.record(z.string(), z.unknown()).nullable().optional(),
    stance: z.string().nullable().optional(),
    stanceUsed: z.record(z.string(), z.unknown()).optional(),
    shiLayers: z.number().int().nonnegative().optional(),
    bossPhase2: z.boolean().optional(),
    tacticHealAt: z.number().int().nonnegative().optional(),
    ver: z.literal(2).optional(),
    clock: z.number().int().nonnegative().optional(),
    phase: z.enum(['player', 'cast', 'enemy', 'settle']).optional(),
    playerNextAt: z.number().int().nonnegative().optional(),
    foeNextAt: z.number().int().nonnegative().nullable().optional(),
    actions: z.array(z.record(z.string(), z.unknown())).optional(),
    cooldowns: z.record(z.string(), z.number().int().nonnegative()).optional(),
    cast: z.record(z.string(), z.unknown()).nullable().optional(),
    queue: z.record(z.string(), z.unknown()).nullable().optional(),
    position: z
      .object({
        me: z.enum(['near', 'mid', 'far']),
        foe: z.enum(['near', 'mid', 'far']),
      })
      .optional(),
    intentQueue: z.array(z.record(z.string(), z.unknown())).optional(),
    effects: z
      .object({
        me: z.array(z.record(z.string(), z.unknown())),
        foe: z.array(z.record(z.string(), z.unknown())),
      })
      .optional(),
  })
  .catchall(z.unknown());

export type CombatState = z.infer<typeof CombatStateSchema>;

export interface IntentState {
  id?: string;
  at: number;
  type: string;
  name: string;
  tell: string;
  interruptible: boolean;
  mul?: number;
  hits?: number;
  v?: number;
  effects?: EffectState[];
  targetPosition?: 'near' | 'mid' | 'far';
  srcId?: string;
  [key: string]: unknown;
}

export interface EffectState {
  id?: string;
  type: string;
  source?: string;
  startAt?: number;
  tickAt?: number;
  endAt?: number;
  ticksLeft?: number;
  value?: number;
  pct?: number;
  mul?: number;
  v?: number;
  turns?: number;
  dispel?: boolean;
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
