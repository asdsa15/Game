import { z } from 'zod';
import { CoreError } from '../errors.ts';
import type { GameState } from './types.ts';

export const DUNGEON_DIFFICULTIES = ['normal', 'hard'] as const;
export const DungeonDifficultySchema = z.enum(DUNGEON_DIFFICULTIES);
export type DungeonDifficulty = z.infer<typeof DungeonDifficultySchema>;

export const DungeonRewardSchema = z
  .object({
    id: z.string().min(1),
    dungeonId: z.string().min(1),
    rank: z.union([z.string(), z.number()]),
    kind: z.string().min(1),
    refId: z.string(),
    count: z.number().int().nonnegative(),
    weight: z.number().finite().nonnegative(),
    unique: z.boolean(),
  })
  .catchall(z.unknown());
export type DungeonReward = z.infer<typeof DungeonRewardSchema>;

export const DungeonRunSchema = z
  .object({
    id: z.string().min(1),
    difficulty: DungeonDifficultySchema,
    room: z.number().int().nonnegative(),
    route: z.array(z.unknown()),
    flags: z.record(z.string(), z.unknown()),
    loot: z.array(DungeonRewardSchema),
    enteredAtTurn: z.number().int().nonnegative(),
    seed: z.union([z.string(), z.number().int()]),
    pendingReward: z.array(DungeonRewardSchema),
  })
  .strict();
export type DungeonRun = z.infer<typeof DungeonRunSchema>;

export const DungeonClearSchema = z
  .object({
    count: z.number().int().nonnegative(),
    firstClearTurn: z.number().int().nonnegative(),
  })
  .catchall(z.unknown());
export type DungeonClear = z.infer<typeof DungeonClearSchema>;

export const DungeonStateSchema = z
  .object({
    dungeon: DungeonRunSchema.nullable(),
    dungeonKnown: z.record(z.string(), z.boolean()),
    dungeonCleared: z.record(z.string(), DungeonClearSchema),
    dungeonBest: z.record(z.string(), z.number().finite().nonnegative()),
    dungeonCooldown: z.record(z.string(), z.number().int().nonnegative()),
    dungeonWindow: z.record(z.string(), z.number().int().nonnegative()),
  })
  .strict();
export type DungeonState = z.infer<typeof DungeonStateSchema>;

export const DUNGEON_DEFAULTS: DungeonState = {
  dungeon: null,
  dungeonKnown: {},
  dungeonCleared: {},
  dungeonBest: {},
  dungeonCooldown: {},
  dungeonWindow: {},
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** 旧 v3 存档没有秘境字段：读取时补空状态，不提升 STATE_VERSION。 */
export function dungeonOf(state: GameState): DungeonState {
  const encounter = record(state.domains.encounter);
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(DUNGEON_DEFAULTS) as (keyof DungeonState)[]) {
    raw[key] = encounter?.[key] ?? structuredClone(DUNGEON_DEFAULTS[key]);
  }
  return DungeonStateSchema.parse(raw);
}

export function requireDungeon(state: GameState): DungeonRun {
  const run = dungeonOf(state).dungeon;
  if (!run) throw new CoreError('COMMAND_PRECONDITION', '当前不在秘境中');
  return run;
}

export interface DungeonInfoRoom {
  id: string;
  index: number;
  type: string;
  title: string;
  text: string;
  options: Record<string, unknown>[];
}

export interface DungeonInfo {
  current: (DungeonRun & { roomInfo: DungeonInfoRoom | null }) | null;
  dungeons: Array<
    Record<string, unknown> & {
      known: boolean;
      cleared: boolean;
      best: number | null;
      cooldownTurns: number;
      cooldown: number;
    }
  >;
  known: Record<string, boolean>;
  cleared: Record<string, DungeonClear>;
  best: Record<string, number>;
  cooldown: Record<string, number>;
  window: Record<string, number>;
}

/** 供 UI/模拟器读取的只读秘境视图；内容缺失时仍返回安全的空视图。 */
export function getDungeonInfo(
  state: GameState,
  content: Readonly<Record<string, unknown>> = {},
): DungeonInfo {
  const snapshot = dungeonOf(state);
  const rooms = Array.isArray(content.DUNGEON_ROOMS)
    ? (content.DUNGEON_ROOMS as Record<string, unknown>[])
    : [];
  const current = snapshot.dungeon;
  const roomInfo = current
    ? (rooms
        .filter(
          (room) =>
            room.dungeonId === current.id &&
            typeof room.index === 'number' &&
            room.index === current.room,
        )
        .sort((a, b) => Number(a.index) - Number(b.index))[0] ?? null)
    : null;
  return {
    current: current
      ? {
          ...current,
          roomInfo: roomInfo
            ? {
                id: String(roomInfo.id ?? ''),
                index: Number(roomInfo.index ?? 0),
                type: String(roomInfo.type ?? 'explore'),
                title: String(roomInfo.title ?? ''),
                text: String(roomInfo.text ?? ''),
                options: Array.isArray(roomInfo.options)
                  ? (roomInfo.options.map(record).filter(Boolean) as Record<string, unknown>[])
                  : [],
              }
            : null,
        }
      : null,
    dungeons: (Array.isArray(content.DUNGEONS)
      ? (content.DUNGEONS as Record<string, unknown>[])
      : []
    ).map((dungeon) => {
      const id = String(dungeon.id ?? '');
      return {
        ...dungeon,
        known: snapshot.dungeonKnown[id] === true,
        cleared: (snapshot.dungeonCleared[id]?.count ?? 0) > 0,
        best: snapshot.dungeonBest[id] ?? null,
        cooldownTurns: Number(dungeon.cooldown ?? 0),
        cooldown: snapshot.dungeonCooldown[id] ?? 0,
      };
    }),
    known: snapshot.dungeonKnown,
    cleared: snapshot.dungeonCleared,
    best: snapshot.dungeonBest,
    cooldown: snapshot.dungeonCooldown,
    window: snapshot.dungeonWindow,
  };
}
