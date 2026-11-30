import { z } from 'zod';
import type { GameState } from './types.ts';

export const SpiritEntrySchema = z
  .object({
    count: z.number().int().positive(),
    hunger: z.number().finite().nonnegative(),
    refined: z.boolean(),
    equipped: z.boolean(),
    xp: z.number().finite().nonnegative(),
  })
  .strict();
export type SpiritEntry = z.infer<typeof SpiritEntrySchema>;

export const SpiritsStateSchema = z
  .object({
    owned: z.record(z.string(), SpiritEntrySchema),
    natalOwned: z.string().nullable(),
  })
  .strict();
export type SpiritsState = z.infer<typeof SpiritsStateSchema>;

export const SPIRITS_DEFAULTS: SpiritsState = { owned: {}, natalOwned: null };

export function spiritsOf(state: GameState): SpiritsState {
  return SpiritsStateSchema.parse(state.domains.spirits ?? SPIRITS_DEFAULTS);
}

export function requireSpirits(state: GameState): SpiritsState {
  if (state.domains.spirits === undefined)
    state.domains.spirits = structuredClone(SPIRITS_DEFAULTS);
  return spiritsOf(state);
}
