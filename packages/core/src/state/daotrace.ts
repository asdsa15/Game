import { z } from 'zod';
import type { GameState } from './types.ts';

export const DaotraceStateSchema = z
  .object({
    traces: z.record(z.string(), z.number().finite().nonnegative()),
    main: z.string().nullable(),
    sub: z.string().nullable(),
    mainReadyTurn: z.number().int().nonnegative(),
    subReadyTurn: z.number().int().nonnegative(),
  })
  .strict();
export type DaotraceState = z.infer<typeof DaotraceStateSchema>;

export const DAOTRACE_DEFAULTS: DaotraceState = {
  traces: {},
  main: null,
  sub: null,
  mainReadyTurn: 0,
  subReadyTurn: 0,
};

export function daotraceOf(state: GameState): DaotraceState {
  return DaotraceStateSchema.parse(state.domains.daotrace ?? DAOTRACE_DEFAULTS);
}

export function requireDaotrace(state: GameState): DaotraceState {
  if (state.domains.daotrace === undefined)
    state.domains.daotrace = structuredClone(DAOTRACE_DEFAULTS);
  return daotraceOf(state);
}
