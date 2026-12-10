import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdCombatAction,
  cmdStartCombat,
  cmdWorldAction,
  companionMaintenanceCosts,
  migrateState,
  natalDomainView,
  toLegacyView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}
const beast = { id: 'huyao', name: '狐妖', el: 'wood', bond: 60, power: 1 };

describe('P3b 本命与灵兽域', () => {
  it('筑基后可补铸本命并完成破境后续', () => {
    const result = run(
      fresh({ xRealm: 2, benming: null, afterBreak: ['forge', 'fate'] }),
      'do_bmforge',
      ['sword', 'metal', '照影剑'],
    );
    expect(toLegacyView(result.state).benming).toMatchObject({
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 1,
    });
    expect(toLegacyView(result.state).afterBreak).toEqual(['fate']);
    expect(() => run(fresh({ xRealm: 1 }), 'do_bmforge', ['sword', 'metal'])).toThrow();
  });

  it('祭炼、进阶与修器共享本命状态', () => {
    const benming = {
      form: 'sword',
      el: 'metal',
      name: '照影剑',
      tier: 1,
      xp: 100,
      dmg: 20,
      temper: 20,
    };
    const advanced = run(fresh({ benming, stones: 100 }), 'do_bmadv');
    expect(toLegacyView(advanced.state).benming).toMatchObject({ tier: 2, xp: 0 });
    const repaired = run(fresh({ benming: { ...benming, tier: 3 }, stones: 100 }), 'do_bmrepair');
    expect(toLegacyView(repaired.state).benming).toMatchObject({ tier: 3, dmg: 0 });
    expect(toLegacyView(repaired.state).stones).toBe(70);
  });

  it('喂养与调教改变亲密、妖力和饱腹记账', () => {
    const fed = run(fresh({ barn: [beast], stones: 500, beastPower: 1 }), 'do_beastfeed');
    expect((toLegacyView(fed.state).barn as Record<string, unknown>[])[0]?.bond).toBe(66);
    expect(toLegacyView(fed.state).beastFedMonth).toBe(fed.state.meta.turn);
    const trained = run(fed.state, 'do_beasttrain');
    expect(toLegacyView(trained.state).beastPower).toBeCloseTo(1.06);
    expect(trained.state.meta.xun).toBe(1);
  });

  it('灵兽六类定位可切换，未知类拒绝', () => {
    const state = fresh({ barn: [beast], warBeast: 0 });
    const combat = run(state, 'do_beastclass', ['combat']);
    expect((toLegacyView(combat.state).barn as Record<string, unknown>[])[0]?.cls).toBe('combat');
    const guard = run(combat.state, 'do_beastclass', ['guard']);
    expect((toLegacyView(guard.state).barn as Record<string, unknown>[])[0]?.cls).toBe('guard');
    expect(() => run(guard.state, 'do_beastclass', ['nope'])).toThrow(/未知灵兽定位/);
  });

  it('开战部署灵兽，兽令与本法术均可执行', () => {
    const started = apply(fresh({ barn: [beast], warBeast: 0 }), cmdStartCombat, undefined, {
      content: CONTENT,
      now: () => 0,
    });
    const combat = (started.state.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    expect(combat.beast).toMatchObject({ name: '狐妖' });
    const moved = apply(
      started.state,
      cmdCombatAction,
      { sub: 'move', arg: 'near' },
      { content: CONTENT, now: () => 0 },
    );
    const acted = apply(
      moved.state,
      cmdCombatAction,
      { sub: 'ext', arg: 'beast_atk' },
      { content: CONTENT, now: () => 0 },
    );
    expect(acted.events.some((event) => event.type === 'log' && event.text.includes('狐妖'))).toBe(
      true,
    );
  });

  it('共命本命出鞘转为耗时行动，温养与兽官仍进入月账', () => {
    const started = apply(
      fresh({ benming: { form: 'bell', name: '守命钟', tier: 3, dmg: 0 } }),
      cmdStartCombat,
      undefined,
      { content: CONTENT, now: () => 0 },
    );
    const pre = run(started.state, 'do_bmpre');
    const combat = (pre.state.domains.combat as Record<string, unknown>).combat as Record<
      string,
      unknown
    >;
    expect(combat.bmVeil).toBe(1);
    expect(combat.bmPreUsed).toBe(true);
    expect(combat.clock).toBe(4);
    expect(
      companionMaintenanceCosts({ benming: { name: '守命钟', tier: 3 }, beastOfficer: true }),
    ).toEqual([
      { name: '本命温养 · 守命钟', stones: 8 },
      { name: '兽官俸禄', stones: 0, xianghuo: 10 },
    ]);
  });

  it('natalDomainView 返回器域进度、材料持有与渡劫成算，并与 do_bmtrial / do_bmdomain 对齐', () => {
    const locked = natalDomainView(
      toLegacyView(fresh({ benming: { form: 'sword', el: 'metal', tier: 3, temper: 50 } })),
      CONTENT,
    );
    expect(locked.unlocked).toBe(false);
    expect(locked.canBreakthrough).toBe(false);
    expect(locked.layers).toHaveLength(3);

    const ready = fresh({
      benming: {
        form: 'sword',
        el: 'metal',
        name: '照影剑',
        tier: 4,
        temper: 50,
        domain: 0,
        domainXp: 100,
        scar: 1,
      },
      bagMat: { tianQueJin: 3 },
      stones: 500,
    });
    const view = natalDomainView(toLegacyView(ready), CONTENT);
    expect(view.unlocked).toBe(true);
    expect(view.canBreakthrough).toBe(true);
    expect(view.nextLayer?.itemName).toBe('天阙金');
    expect(view.nextLayer?.owned).toBe(3);
    expect(view.nextLayer?.rate).toBeCloseTo(0.6);
    expect(view.nextTrial?.warn).toContain('器域上空');

    const omen = run(ready, 'do_bmtrial');
    expect(omen.events.some((event) => event.type === 'log' && event.text.includes('60%'))).toBe(
      true,
    );
  });
});
