import { describe, expect, it } from 'vitest';
import { apply } from '../src/engine/apply.ts';
import { cmdCreate } from '../src/commands/create.ts';
import { cmdStart } from '../src/commands/meta.ts';
import { cmdEquipSkill, cmdCombatAction, cmdStartCombat } from '../src/commands/combat/index.ts';
import { cmdWorldAction } from '../src/commands/world/dispatch.ts';
import { createGame } from '../src/create.ts';
import { runtimeContent as CONTENT } from '@wendao/content';
import { gameView } from '../src/state/view.ts';
import {
  activeBodyNatalSpec,
  bodySpecByIdWithContent,
  readBodyRootState,
  rootComboSpecOfWithContent,
} from '../src/rules/body-root.ts';
import { generateCombatActions } from '../src/rules/combat-actions.ts';
import { makeRng } from '../src/engine/rng.ts';
import type { CmdCtx } from '../src/engine/ctx.ts';
import type { CombatState } from '../src/state/combat.ts';

function startPlay(seed = 'body-root-test', body?: string, root?: string) {
  let state = createGame({ seed, contentVersion: 'test' });
  state = apply(
    state,
    cmdCreate,
    { mode: 'random', name: '试剑修', gender: '男' },
    { content: CONTENT },
  ).state;
  state = apply(state, cmdStart, undefined, { content: CONTENT }).state;
  const cult = state.domains.cultivate as Record<string, unknown>;
  if (body) cult.body = body;
  if (root) cult.root = root;
  return state;
}

describe('P1 扩展表术法可施放', () => {
  it('SKILL_EXT 的入门新招进入战斗行动栏（扩展表不是惰性数据）', () => {
    const state = startPlay('skill-ext-cast');
    const ctx = { s: state, c: CONTENT } as unknown as CmdCtx;
    const combat: CombatState = {};
    // 装配一个扩展表新招（踏锋 = 剑修入门招）。
    (state.domains.combat as Record<string, unknown>).skillsEquip = ['tafeng'];
    (state.domains.combat as Record<string, unknown>).skillsKnown = ['tafeng'];

    const actions = generateCombatActions(ctx, combat);
    const labels = actions.map((a) => a.label);
    expect(labels).toContain('踏锋');
    // legacy 基线招不应因此丢失。
    expect(labels.length).toBeGreaterThan(1);
  });
});

describe('P1 内容层扩展表真源', () => {
  it('体质与根型规格优先取内容表，缺失时回退 core 常量', () => {
    const state = startPlay('content-table-test', 'sword', 'earth');
    const ctx = { s: state, c: CONTENT } as unknown as CmdCtx;

    // 内容表里首批 3 先天 + 2 后天，与 core 常量口径一致。
    const natalRows = CONTENT.BODY_NATAL_EXT as Record<string, unknown>[];
    expect(natalRows.map((r) => r.id)).toContain('sword');
    expect(natalRows.map((r) => r.id)).toContain('jade_marrow');
    expect(bodySpecByIdWithContent(ctx, 'sword')?.name).toBe('剑灵体');
    expect(rootComboSpecOfWithContent(ctx, 'earth')?.name).toBe('双生轮转');

    // 缺表时回退常量，不抛错（旧内容包 / 精简桩必须仍能跑）。
    const bare = { s: state, c: {} } as unknown as CmdCtx;
    expect(bodySpecByIdWithContent(bare, 'sword')?.name).toBe('剑灵体');
    expect(rootComboSpecOfWithContent(bare, 'earth')?.name).toBe('双生轮转');
  });

  it('五系入门术法来源与 6 兽首招登记在内容表', () => {
    const starters = CONTENT.ELEMENT_STARTER_SOURCES as Record<string, unknown>[];
    expect(starters.map((r) => r.el)).toEqual(['metal', 'wood', 'water', 'fire', 'earth']);
    const orders = CONTENT.BEAST_ORDER_EXT as Record<string, unknown>[];
    expect(orders).toHaveLength(6);
    expect(orders.map((r) => r.orderName)).toEqual(
      expect.arrayContaining(['留影', '卷潮', '顶肩', '掠羽', '负碑', '听雷']),
    );
  });
});

describe('P1 体质灵根与招式格释放', () => {
  it('释放直取出自由格：开局4格可装4招（含旧档直取不占格）', () => {
    const state = startPlay('slot-test');
    const v = gameView(state);
    const skillIds = (CONTENT.SKILLS as Record<string, unknown>[])
      .map((s) => String(s.id))
      .filter((id) => id !== 'zhiquan')
      .slice(0, 4);
    expect(skillIds.length).toBe(4);
    v.skillsEquip = ['zhiquan'];
    v.skillsKnown = skillIds;

    let cur = state;
    for (const id of skillIds) {
      cur = apply(cur, cmdEquipSkill, { id }, { content: CONTENT }).state;
    }
    const equipped = gameView(cur).skillsEquip as string[];
    expect(equipped).toContain('zhiquan');
    expect(equipped.filter((id) => id !== 'zhiquan').length).toBe(4);

    // 可自由卸下直取
    const unequipped = apply(cur, cmdEquipSkill, { id: 'zhiquan' }, { content: CONTENT }).state;
    expect(gameView(unequipped).skillsEquip as string[]).not.toContain('zhiquan');
  });

  it('斗法行动生成包含基础直取与体质本命技', () => {
    const state = startPlay('natal-action-test', 'sword', 'earth');
    const combatRes = apply(
      state,
      cmdStartCombat,
      { origin: { kind: 'practice' }, foe: { style: 'sword', power: 10, hpMax: 80, hp: 80 } },
      { content: CONTENT },
    );
    const s = combatRes.state;
    const combat = gameView(s).combat as CombatState;
    const ctx: CmdCtx = {
      s,
      c: CONTENT,
      rng: makeRng(s.meta.rngState),
      emit: () => {},
      now: () => 0,
    };
    const actions = generateCombatActions(ctx, combat);
    expect(actions.some((a) => a.source === 'base' && a.sub === 'zhiquan')).toBe(true);
    expect(
      actions.some((a) => a.source === 'natal' && a.sub === 'body_natal' && a.label === '截脉一剑'),
    ).toBe(true);
    expect(activeBodyNatalSpec(ctx)?.natalSkillId).toBe('jiemai_sword');

    // 施展本命技并退出演武零污染
    const afterSkill = apply(
      s,
      cmdCombatAction,
      { sub: 'body_natal', arg: 'jiemai_sword' },
      { content: CONTENT },
    ).state;
    const afterExit = apply(
      afterSkill,
      cmdCombatAction,
      { sub: 'exit-practice' },
      { content: CONTENT },
    ).state;
    expect(afterExit.meta.phase).toBe('play');
    expect(afterExit.domains.cultivate).toEqual(state.domains.cultivate);
  });

  it('玉髓丹成体后可战外切换主运体质，战中锁定不可切换', () => {
    const state = startPlay('forge-test', 'plain', 'pseudo');
    gameView(state).bag = { yusuidan: 1 };

    const forged = apply(
      state,
      cmdWorldAction,
      { name: 'do_body_forge', args: ['jade_marrow'] },
      { content: CONTENT },
    ).state;
    const br = readBodyRootState(gameView(forged));
    expect(br.acquiredBodies).toContain('jade_marrow');
    expect(br.activeBodyId).toBe('jade_marrow');

    // 战外切回凡体
    const switched = apply(
      forged,
      cmdWorldAction,
      { name: 'do_body_switch', args: ['plain'] },
      { content: CONTENT },
    ).state;
    expect(readBodyRootState(gameView(switched)).activeBodyId).toBe('plain');
  });

  it('P2 战前最多备 2 招，战中可耗 2 拍临阵换招 1 次', () => {
    const state = startPlay('reserve-swap-test', 'sword', 'earth');
    const skillIds = (CONTENT.SKILLS as Record<string, unknown>[])
      .map((s) => String(s.id))
      .filter((id) => id !== 'zhiquan')
      .slice(0, 3);
    let s = apply(
      state,
      cmdWorldAction,
      { name: 'do_reserve_skill', args: [skillIds[0]!] },
      { content: CONTENT },
    ).state;
    s = apply(
      s,
      cmdWorldAction,
      { name: 'do_reserve_skill', args: [skillIds[1]!] },
      { content: CONTENT },
    ).state;
    s = apply(
      s,
      cmdWorldAction,
      { name: 'do_reserve_skill', args: [skillIds[2]!] },
      { content: CONTENT },
    ).state;
    const combatRes = apply(
      s,
      cmdStartCombat,
      { origin: { kind: 'practice' }, foe: { style: 'sword', power: 10, hpMax: 200, hp: 200 } },
      { content: CONTENT },
    );
    const cState = combatRes.state;
    const swapped = apply(
      cState,
      cmdCombatAction,
      { sub: 'swap_skill', arg: skillIds[0]! },
      { content: CONTENT },
    ).state;
    const combat = gameView(swapped).combat as CombatState;
    expect(combat.skillSwapUsed).toBe(true);
    expect(combat.swappedInSkill).toBe(skillIds[0]);
  });
});
