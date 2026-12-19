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
import { RUIN_SITES, ruinChoices } from '../src/rules/ruin.ts';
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

  it('P2 支持设定二阶进化分叉与援兽战中换阵（每战限 1 次）', () => {
    const base = setupWithBeast('p2-beast-swap');
    const v = gameView(base);
    v.barn = [
      { id: 'yanque', name: '焰雀', el: 'fire', bond: 45, hunger: 80, evol: 1 },
      { id: 'xuangui', name: '玄龟', el: 'water', bond: 40, hunger: 80, evol: 1 },
    ];
    let s = apply(
      base,
      cmdWorldAction,
      { name: 'do_beast_branch', args: ['que_chi'] },
      { content: CONTENT },
    ).state;
    s = apply(
      s,
      cmdWorldAction,
      { name: 'do_beast_support', args: [1] },
      { content: CONTENT },
    ).state;
    const barn = gameView(s).barn as Record<string, unknown>[];
    expect(barn[0]?.branch).toBe('que_chi');

    s = apply(
      s,
      cmdStartCombat,
      { origin: { kind: 'practice' }, foe: { style: 'sword', power: 10, hpMax: 200, hp: 200 } },
      { content: CONTENT },
    ).state;
    s = apply(s, cmdCombatAction, { sub: 'beast_swap' }, { content: CONTENT }).state;
    const combat = gameView(s).combat as CombatState;
    expect((combat.beast as Record<string, unknown>)?.id).toBe('xuangui');
    expect(combat.beastSwapUsed).toBe(true);
  });

  it('连续训练 3 次习得兽令协同，且遗迹同游/剑冢/归墟路线完整', () => {
    let s = setupWithBeast();
    for (let i = 0; i < 3; i++) {
      s = apply(s, cmdWorldAction, { name: 'do_beasttrain', args: [] }, { content: CONTENT }).state;
    }
    const barn = gameView(s).barn as Record<string, unknown>[];
    expect(barn[0]?.learnedOrder).toBe(true);

    const v = gameView(s);
    const jianzhong = RUIN_SITES.find((site) => site.id === 'jianzhong')!;
    const guixu = RUIN_SITES.find((site) => site.id === 'guixu')!;
    const jianLore = ruinChoices(v, jianzhong, 'lore').map((c) => c.key);
    expect(jianLore).toEqual(
      expect.arrayContaining(['beast_forage', 'sword_body', 'sword_return', 'sword_melt']),
    );
    const guixuFork = ruinChoices(v, guixu, 'fork').map((c) => c.key);
    expect(guixuFork).toEqual(['guixu_dive', 'guixu_bank', 'guixu_break']);
  });
});
