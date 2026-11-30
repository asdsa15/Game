import { z } from 'zod';
import type { GameState } from './types.ts';

export const CaveStateSchema = z
  .object({
    grade: z.number().int().min(0).max(3),
    foundation: z.number().finite().nonnegative(),
    plants: z.record(z.string(), z.number().int().nonnegative()),
    facilities: z.record(z.string(), z.unknown()),
    disaster: z
      .object({
        dueYear: z.number().int(),
        warned: z.boolean(),
        activeId: z.string().nullable(),
      })
      .strict(),
    disastersSurvived: z.number().int().nonnegative(),
  })
  .catchall(z.unknown());
export type CaveState = z.infer<typeof CaveStateSchema>;

export const CAVE_DEFAULTS: CaveState = {
  grade: 0,
  foundation: 0,
  plants: {},
  facilities: {},
  disaster: { dueYear: 397, warned: false, activeId: null },
  disastersSurvived: 0,
};

export function caveOf(state: GameState): CaveState {
  const raw = state.domains.cave;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...structuredClone(CAVE_DEFAULTS),
      disaster: { dueYear: state.meta.year + 10, warned: false, activeId: null },
    };
  }
  const value = raw as Record<string, unknown>;
  return CaveStateSchema.parse({
    ...structuredClone(CAVE_DEFAULTS),
    ...value,
    disaster: { ...CAVE_DEFAULTS.disaster, ...((value.disaster as object | undefined) ?? {}) },
  });
}

export function requireCave(state: GameState): CaveState {
  if (state.domains.cave === undefined) state.domains.cave = structuredClone(CAVE_DEFAULTS);
  return caveOf(state);
}
