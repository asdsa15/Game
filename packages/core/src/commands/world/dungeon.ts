import type { Command } from '../../engine/ctx.ts';
import { requireDungeon, type DungeonDifficulty } from '../../state/dungeon.ts';
import { claimDungeon, chooseDungeon, enterDungeon, retreatDungeon } from '../../rules/dungeon.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { requirePlay } from '../cultivate/shared.ts';

export interface DungeonEnterArgs {
  id: string;
  difficulty?: DungeonDifficulty;
}

export const cmdDungeonEnter: Command<DungeonEnterArgs> = (ctx, args) => {
  requirePlay(ctx);
  enterDungeon(ctx, args.id, args.difficulty);
};

export const cmdDungeonChoose: Command<{ key: string }> = (ctx, args) => {
  requirePlay(ctx);
  const request = chooseDungeon(ctx, args.key);
  if (!request || ctx.s.meta.phase !== 'play') return;
  if (request.kind === 'boss') {
    const run = requireDungeon(ctx.s);
    const dungeon = (
      Array.isArray(ctx.c.DUNGEONS) ? (ctx.c.DUNGEONS as Record<string, unknown>[]) : []
    ).find((row) => row.id === run.id);
    if (!dungeon) return;
    const modifier = run.difficulty === 'hard' ? 1.18 : 1;
    const hpMax = Math.max(1, Math.round(Number(dungeon.bossHp ?? 100) * modifier));
    cmdStartCombat(ctx, {
      origin: { kind: 'dungeon', roomId: request.roomId },
      foe: {
        name: String(dungeon.bossName ?? '秘境守境者'),
        power: Math.max(1, Math.round(Number(dungeon.bossPower ?? 10) * modifier)),
        hp: hpMax,
        hpMax,
        rank: Math.max(0, Number(dungeon.minRealm ?? 0) + 1),
      },
    });
    return;
  }
  cmdStartCombat(ctx, { origin: { kind: 'dungeon', roomId: request.roomId } });
};

export const cmdDungeonRetreat: Command = (ctx) => {
  requirePlay(ctx);
  retreatDungeon(ctx);
};

export const cmdDungeonClaim: Command<{ choice: unknown }> = (ctx, args) => {
  requirePlay(ctx);
  claimDungeon(ctx, args.choice);
};
