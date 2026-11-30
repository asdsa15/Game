import { z } from 'zod';
import type { GameState } from './types.ts';

export const CodexStateSchema = z
  .object({
    seen: z.record(z.string(), z.number().int().nonnegative()),
  })
  .strict();
export type CodexState = z.infer<typeof CodexStateSchema>;

export const CODEX_DEFAULTS: CodexState = { seen: {} };

export function codexOf(state: GameState): CodexState {
  return CodexStateSchema.parse(state.domains.codex ?? CODEX_DEFAULTS);
}

export function requireCodex(state: GameState): CodexState {
  if (state.domains.codex === undefined) state.domains.codex = structuredClone(CODEX_DEFAULTS);
  return codexOf(state);
}
