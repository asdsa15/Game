import { z } from 'zod';
import { CreationOriginSchema } from './grants.ts';

/** 榜单：三档口径，与 `apps/api/src/routes/leaderboard.ts` 对齐。 */
export const BoardSchema = z.enum(['score', 'realm', 'age']);
export type Board = z.infer<typeof BoardSchema>;

/** 榜单分轨：fair（随机/旧档正榜）、granted（天官赐福授权榜）、all（总览）。 */
export const LeaderboardTrackSchema = z.enum(['fair', 'granted', 'all']);
export type LeaderboardTrack = z.infer<typeof LeaderboardTrackSchema>;

export const LeaderboardQuerySchema = z.object({
  board: BoardSchema.default('score'),
  track: LeaderboardTrackSchema.default('fair'),
  page: z.coerce.number().int().min(1).max(200).default(1),
  size: z.coerce.number().int().min(1).max(100).default(50),
});
export type LeaderboardQuery = z.infer<typeof LeaderboardQuerySchema>;

export const LeaderboardRowSchema = z.object({
  rank: z.number().int().positive(),
  nickname: z.string(),
  ending: z.string(),
  realm: z.number().int(),
  age: z.number().int(),
  score: z.number().int(),
  creationOrigin: CreationOriginSchema.default('random'),
  endedAt: z.string(),
});
export type LeaderboardRow = z.infer<typeof LeaderboardRowSchema>;
