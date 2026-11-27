import { z } from 'zod';

/**
 * 结局上报。**不收 score**：分数由服务端 `lib/score.ts` 算。
 * 必须带 commands，由服务端重放后再决定是否上榜。
 */
export const MAX_REPLAY_COMMANDS = 5000;
export const MAX_REPLAY_ARG_CHARS = 65_536;
export const MAX_REPLAY_ARG_DEPTH = 8;

function validReplayJson(value: unknown, depth = 0, seen = new WeakSet<object>()): boolean {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.length <= 4096;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (depth > MAX_REPLAY_ARG_DEPTH || seen.has(value)) return false;
  if (typeof (value as { toJSON?: unknown }).toJSON === 'function') return false;

  seen.add(value);
  let valid = true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string' && item.length > 4096) {
        valid = false;
        break;
      }
      if (!validReplayJson(item, depth + 1, seen)) {
        valid = false;
        break;
      }
    }
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      valid = false;
    } else {
      for (const [key, item] of Object.entries(value)) {
        if (key.length > 256 || (typeof item === 'string' && item.length > 4096)) {
          valid = false;
          break;
        }
        if (!validReplayJson(item, depth + 1, seen)) {
          valid = false;
          break;
        }
      }
    }
  }
  seen.delete(value);
  return valid;
}

const ReplayArgsSchema = z.unknown().superRefine((value, ctx) => {
  if (value === undefined) return;
  if (!validReplayJson(value)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: '命令参数必须是受限的 JSON 值' });
    return;
  }
  if (JSON.stringify(value).length > MAX_REPLAY_ARG_CHARS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: '命令参数过大' });
  }
});

export const RunCommandSchema = z
  .object({
    name: z.string().min(1).max(64),
    args: ReplayArgsSchema.optional(),
  })
  .strict();

export type RunCommand = z.infer<typeof RunCommandSchema>;

export const RunSubmitBodySchema = z.object({
  seed: z.string().min(1).max(128),
  ending: z.string().min(1).max(32),
  realm: z.coerce.number().int().min(0).max(12),
  age: z.coerce.number().int().min(0).max(2000),
  commands: z.array(RunCommandSchema).max(MAX_REPLAY_COMMANDS),
});
export type RunSubmitBody = z.infer<typeof RunSubmitBodySchema>;

export const RunRowSchema = z.object({
  id: z.string(),
  seed: z.string(),
  ending: z.string(),
  realm: z.number().int(),
  age: z.number().int(),
  score: z.number().int(),
  verified: z.boolean(),
  replayHash: z.string().nullable().optional(),
  contentVersion: z.string().nullable().optional(),
  commands: z.array(RunCommandSchema).nullable().optional(),
  endedAt: z.string(),
});
export type RunRow = z.infer<typeof RunRowSchema>;
