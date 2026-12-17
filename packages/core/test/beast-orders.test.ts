import { describe, expect, it } from 'vitest';
import { apply } from '../src/engine/apply.ts';
import { cmdCreate } from '../src/commands/create.ts';
import { cmdStart } from '../src/commands/meta.ts';
import { cmdCombatAction, cmdCombatWait, cmdStartCombat } from '../src/commands/combat/index.ts';
import { cmdWorldAction } from '../src/commands/world/dispatch.ts';
import { createGame } from '../src/create.ts';
import { runtimeContent as CONTENT } from '@wendao/content';
import { gameView } from '../src/state/view.ts';
import { beastStanceOf } from '../src/rules/beast-orders.ts';
import { generateCombatActions } from '../src/rules/combat-actions.ts';
import { makeRng } from '../src/engine/rng.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import type { CombatState } from '../src/state/combat.ts';

function setupWithBeast(seed = 'beast-order-test') {
  let state = createGame({ seed, contentVersion: 'test' });
  state = apply(
    state,
    cmdCreate,
    { mode: 'random', name: '御兽弟子', gender: '女' },
    { content: CONTENT },
  ).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  const v = gameView(state);
  v.mp = 100;
  v.mpMax = 100;
  v.barn = [{ id: 'yanque', name: '焰雀', el: 'fire', bond: 45, hunger: 80, evol: 1 }];
  v.warBeast = 0;
  return state;
}

describe('P1 御兽兽令与人兽协击', () => {
  it('do_beast_stance 切换出战姿态并持久化', () => {
    const base = setupWithBeast();
    const res = apply(
      base,
      cmdWorldAction,
      { name: 'do_beast_stance', args: ['guard'] },
      { content: CONTENT },
    ).state;
    const barn = gameView(res).barn as Record<string, unknown>[];
    expect(beastStanceOf(barn[0]!)).toBe('guard');
  });

  it('斗法中可发动兽首招「掠羽」与「人兽协击」（每战限 1 次）', () => {
    const base = setupWithBeast();
    const combatRes = apply(
      base,
      cmdStartCombat,
      { origin: { kind: 'practice' }, foe: { style: 'sword', power: 10, hpMax: 200, hp: 200 } },
      { content: CONTENT },
    );
    let s = combatRes.state;
    const ctx: CmdCtx = {
      s,
      c: CONTENT,
      rng: makeRng(s.meta.rngState),
      emit: () => {},
      now: () => 0,
    };
    const actions = generateCombatActions(ctx, gameView(s).combat as CombatState);
    expect(actions.some((a) => a.sub === 'beast_order' && a.label === '焰雀·掠羽')).toBe(true);
    expect(actions.some((a) => a.sub === 'beast_combo' && a.ready)).toBe(true);

    s = apply(
      s,
      cmdCombatAction,
      { sub: 'beast_order', arg: 'yanque' },
      { content: CONTENT },
    ).state;
    for (let i = 0; i < 6; i++) {
      const c = gameView(s).combat as CombatState | null;
      if (!c || (c.playerNextAt ?? 0) <= (c.clock ?? 0)) break;
      s = apply(s, cmdCombatWait, undefined, { content: CONTENT }).state;
    }
    s = apply(s, cmdCombatAction, { sub: 'beast_combo' }, { content: CONTENT }).state;
    const ctx3: CmdCtx = {
      s,
      c: CONTENT,
      rng: makeRng(s.meta.rngState),
      emit: () => {},
      now: () => 0,
    };
    const actions3 = generateCombatActions(ctx3, gameView(s).combat as CombatState);
    const combo3 = actions3.find((a) => a.sub === 'beast_combo');
    expect(combo3?.ready).toBe(false);
    expect(combo3?.usesLeft).toBe(0);
  });
});
