import { z } from 'zod';
import type { GameState } from './types.ts';

export const TitlesStateSchema = z
  .object({
    owned: z.array(z.string()),
    worn: z.string().nullable(),
  })
  .strict();
export type TitlesState = z.infer<typeof TitlesStateSchema>;

export const TITLES_DEFAULTS: TitlesState = { owned: [], worn: null };

export function titlesOf(state: GameState): TitlesState {
  const value = state.domains.meta;
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>).titles
      : undefined;
  return TitlesStateSchema.parse(raw ?? TITLES_DEFAULTS);
}

export function requireTitles(state: GameState): TitlesState {
  const value = state.domains.meta;
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('domains.meta 必须是对象');
  }
  const meta = value as Record<string, unknown>;
  if (meta.titles === undefined) meta.titles = structuredClone(TITLES_DEFAULTS);
  return titlesOf(state);
}
