import type { Command } from '../../engine/ctx.ts';
import { requirePlay } from '../cultivate/shared.ts';
import { cmdStartCombat } from '../combat/index.ts';
import { enterTrial, trialById, type TrialDefinition } from '../../rules/trial.ts';
import { CoreError } from '../../errors.ts';

function bossFoe(def: TrialDefinition) {
  return {
    name: def.bossName,
    power: Math.max(1, def.bossPower),
    hp: Math.max(1, def.bossHp),
    hpMax: Math.max(1, def.bossHp),
    rank: Math.max(0, def.minRealm + 1),
  };
}

/** 进入历练关卡：校验解锁与所在州，开 Boss 战。 */
export const cmdTrialEnter: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const def = enterTrial(ctx, args.id);
  if (!def.bossName) throw new CoreError('COMMAND_PRECONDITION', '此关暂无可挑战的敌人');
  cmdStartCombat(ctx, {
    origin: { kind: 'trial', trialId: def.id, boss: true },
    foe: bossFoe(def),
  });
};

/** 重复挑战已通关的历练 Boss（刷星/刷奖励）。 */
export const cmdTrialFight: Command<{ id: string }> = (ctx, args) => {
  requirePlay(ctx);
  const def = trialById(ctx, args.id);
  if (!def.bossName) throw new CoreError('COMMAND_PRECONDITION', '此关暂无可挑战的敌人');
  cmdStartCombat(ctx, {
    origin: { kind: 'trial', trialId: def.id, boss: true },
    foe: bossFoe(def),
  });
};
