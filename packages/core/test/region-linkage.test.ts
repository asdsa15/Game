import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdAdvanceXun,
  cmdWorldAction,
  migrateState,
  readFocus,
  readLedger,
  regionLinkageView,
  toLegacyView,
  worldFocusView,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    {
      ...(fixture.state as Record<string, unknown>),
      year: 388,
      month: 1,
      turn: 0,
      xun: 0,
      stones: 100,
      timed: null,
      timedDone: {},
      ...overrides,
    },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: 'region-linkage' },
  );
}

function advance(state: GameState, xun: number): GameState {
  let next = state;
  let left = xun;
  while (left > 0) {
    const step = Math.min(12, left);
    next = apply(next, cmdAdvanceXun, { n: step }, { content: CONTENT, now: () => 0 }).state;
    left -= step;
  }
  return next;
}

function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}

describe('联动扩加 · 北原断剑 / 归墟水患（离线也能收束）', () => {
  it('北原断剑四月现世、十月无人接则归冢；归墟水患六月起水、九月乡人自行平息', () => {
    let state = fresh();
    state = advance(state, 9); // 四月
    const april = toLegacyView(state);
    const sword = readFocus(april).slots.find((slot) => slot.id === 'beiyuan_sword_legacy:388');
    expect(sword).toMatchObject({
      kind: 'sword_legacy',
      region: 'beiyuan',
      place: 'jianzhong_gate',
      status: 'open',
      holder: 'jianzhongshou',
    });
    expect(worldFocusView(april).markers).toContainEqual(
      expect.objectContaining({ region: 'beiyuan', kind: 'sword_legacy', title: '北原断剑' }),
    );

    state = advance(state, 6); // 六月
    const june = toLegacyView(state);
    const flood = readFocus(june).slots.find((slot) => slot.id === 'xisha_flood:388');
    expect(flood).toMatchObject({
      kind: 'flood',
      region: 'xisha',
      place: 'guixu_gate',
      status: 'open',
      need: 3,
      have: 0,
      holder: 'guixubaidu',
    });
    expect(worldFocusView(june).markers).toContainEqual(
      expect.objectContaining({ region: 'xisha', kind: 'flood', title: '归墟水患' }),
    );

    state = advance(state, 9); // 九月
    const september = toLegacyView(state);
    expect(readFocus(september).slots.find((slot) => slot.id === 'xisha_flood:388')).toMatchObject({
      status: 'resolved',
      have: 3,
      outcome: 'offline',
    });
    const relieved = readLedger(september).detail.find(
      (entry) => entry.id === 'ledger:xisha_flood:388:relieved',
    );
    expect(relieved).toMatchObject({ kind: 'flood_relieved', region: 'xisha' });
    expect(relieved?.summary).toContain('水眼回落');
    expect(worldFocusView(september).markers.some((marker) => marker.kind === 'flood')).toBe(false);

    state = advance(state, 3); // 十月
    const october = toLegacyView(state);
    expect(
      readFocus(october).slots.find((slot) => slot.id === 'beiyuan_sword_legacy:388'),
    ).toMatchObject({ status: 'resolved', outcome: 'offline' });
    const returned = readLedger(october).detail.find(
      (entry) => entry.id === 'ledger:beiyuan_sword_legacy:388:offline',
    );
    expect(returned).toMatchObject({ kind: 'sword_legacy', region: 'beiyuan' });
    expect(returned?.summary).toContain('重新埋回剑丘');
    expect(worldFocusView(october).markers.some((marker) => marker.kind === 'sword_legacy')).toBe(
      false,
    );
  });

  it('北原断剑自用：断剑之体 / 金灵根 / 剑意灵兽共鸣给额外悟性经验与残锋材料', () => {
    const base = fresh({
      flags: {
        bodyRoot: {
          activeBodyId: 'broken_sword_body',
          acquiredBodies: ['broken_sword_body'],
          trackedBodyId: 'broken_sword_body',
        },
      },
      rootEls: ['metal'],
      barn: [{ id: 'leiying', name: '雷鹰', el: 'metal', bond: 50 }],
      warBeast: 0,
      beastFedMonth: 100,
    });
    const state = advance(base, 9);
    const before = toLegacyView(state);
    const insightBefore = Number(before.insightXp ?? 0);
    const bondBefore = Number((before.barn as { bond: number }[])[0]?.bond ?? 0);
    const chosen = run(state, 'do_swordlegacy_choose', ['self']).state;
    const view = toLegacyView(chosen);
    expect((view.bagMat as Record<string, number>).duanjian_canfeng).toBe(1);
    expect(Number(view.insightXp)).toBe(insightBefore + 14);
    expect((view.barn as { bond: number }[])[0]?.bond).toBe(bondBefore + 1);
    expect(
      readFocus(view).slots.find((slot) => slot.id === 'beiyuan_sword_legacy:388'),
    ).toMatchObject({
      status: 'resolved',
      outcome: 'self',
    });
    const entry = readLedger(view).detail.find(
      (row) => row.id === 'ledger:beiyuan_sword_legacy:388:resolved',
    );
    expect(entry).toMatchObject({ kind: 'sword_legacy', region: 'beiyuan' });
    expect(entry?.summary).toContain('共鸣');
    const again = run(chosen, 'do_swordlegacy_choose', ['self']);
    expect(again.events).toContainEqual(expect.objectContaining({ type: 'notice' }));
  });

  it('北原断剑补本命器需已铸本命器，传给弟子需有在世弟子', () => {
    const noGear = advance(fresh(), 9);
    expect(
      regionLinkageView(toLegacyView(noGear), CONTENT, 'beiyuan').slots[0]?.options.find(
        (option) => option.id === 'benming',
      ),
    ).toMatchObject({ available: false, reason: '需已铸本命器' });
    expect(run(noGear, 'do_swordlegacy_choose', ['benming']).events).toContainEqual(
      expect.objectContaining({ type: 'notice' }),
    );
    expect(
      regionLinkageView(toLegacyView(noGear), CONTENT, 'beiyuan').slots[0]?.options.find(
        (option) => option.id === 'disciple',
      ),
    ).toMatchObject({ available: false, reason: '需有在世弟子' });

    const withGear = advance(
      fresh({ benming: { form: 'sword', tier: 1, dmg: 10, name: '青锋' } }),
      9,
    );
    const gearDone = run(withGear, 'do_swordlegacy_choose', ['benming']).state;
    expect((toLegacyView(gearDone).benming as { dmg: number }).dmg).toBe(16);
    expect(
      worldFocusView(toLegacyView(gearDone)).markers.some((m) => m.kind === 'sword_legacy'),
    ).toBe(false);

    const withDisciple = advance(
      fresh({
        disciples: [{ id: 'd1', name: '阿青', npcId: 'luzhiwei', alive: true, bond: 40 }],
      }),
      9,
    );
    const fameBefore = Number(toLegacyView(withDisciple).fame ?? 0);
    const discDone = run(withDisciple, 'do_swordlegacy_choose', ['disciple']).state;
    const discView = toLegacyView(discDone);
    expect((discView.disciples as { bond: number }[])[0]?.bond).toBe(46);
    expect(Number(discView.fame)).toBe(fameBefore + 3);
    expect(
      readLedger(discView).detail.find(
        (row) => row.id === 'ledger:beiyuan_sword_legacy:388:resolved',
      )?.summary,
    ).toContain('阿青');
  });

  it('归墟水患三路援助：仙道扣石、神道需神道、水系灵兽探查扣亲密', () => {
    const june = advance(fresh({ stones: 200 }), 15);
    const view = toLegacyView(june);
    const stonesBefore = Number(view.stones);
    const options = regionLinkageView(view, CONTENT, 'xisha').slots[0]!.options;
    expect(options.find((o) => o.id === 'immortal')).toMatchObject({ available: true });
    expect(options.find((o) => o.id === 'divine')).toMatchObject({
      available: false,
      reason: '需走神道',
    });
    expect(options.find((o) => o.id === 'beast')).toMatchObject({
      available: false,
      reason: '需水系灵兽（蛟 / 玄龟）',
    });

    const once = run(june, 'do_floodrelief', ['immortal']).state;
    expect(Number(toLegacyView(once).stones)).toBe(stonesBefore - 30);
    expect(readFocus(toLegacyView(once)).slots.find((s) => s.kind === 'flood')).toMatchObject({
      have: 1,
      status: 'open',
    });
    expect(
      readLedger(toLegacyView(once)).detail.find(
        (row) => row.id === 'ledger:xisha_flood:388:relief:1',
      ),
    ).toMatchObject({ kind: 'flood_relief' });
    const twice = run(once, 'do_floodrelief', ['immortal']).state;
    const thrice = run(twice, 'do_floodrelief', ['immortal']).state;
    const doneView = toLegacyView(thrice);
    expect(Number(doneView.stones)).toBe(stonesBefore - 90);
    expect(readFocus(doneView).slots.find((s) => s.kind === 'flood')).toMatchObject({
      status: 'resolved',
      have: 3,
      outcome: 'immortal',
    });
    const resolvedEntry = readLedger(doneView).detail.find(
      (row) => row.id === 'ledger:xisha_flood:388:relieved',
    );
    expect(resolvedEntry?.summary).toContain('沙路重新露');
    expect(worldFocusView(doneView).markers.some((m) => m.kind === 'flood')).toBe(false);

    // 神道路线：同一水位下改走神道，不扣灵石
    const shenState = structuredClone(june);
    (shenState.domains.cultivate as Record<string, unknown>).cultivation = 'shen';
    expect(
      regionLinkageView(toLegacyView(shenState), CONTENT, 'xisha').slots[0]!.options.find(
        (o) => o.id === 'divine',
      ),
    ).toMatchObject({ available: true });
    const divine = run(shenState, 'do_floodrelief', ['divine']).state;
    expect(Number(toLegacyView(divine).stones)).toBe(stonesBefore);
    expect(readFocus(toLegacyView(divine)).slots.find((s) => s.kind === 'flood')).toMatchObject({
      have: 1,
    });

    // 水系灵兽路线：蛟 / 玄龟可探流，焰雀不可
    const waterBeast = advance(
      fresh({
        barn: [{ id: 'jiaolong', name: '蛟', el: 'water', bond: 50 }],
        warBeast: 0,
        beastFedMonth: 100,
      }),
      15,
    );
    expect(
      regionLinkageView(toLegacyView(waterBeast), CONTENT, 'xisha').slots[0]!.options.find(
        (o) => o.id === 'beast',
      ),
    ).toMatchObject({ available: true });
    const scouted = run(waterBeast, 'do_floodrelief', ['beast']).state;
    const scoutedView = toLegacyView(scouted);
    expect(readFocus(scoutedView).slots.find((s) => s.kind === 'flood')).toMatchObject({
      have: 1,
    });
    expect((scoutedView.barn as { bond: number }[])[0]?.bond).toBe(
      Number((toLegacyView(waterBeast).barn as { bond: number }[])[0]?.bond) - 1,
    );

    const fireBeast = advance(
      fresh({
        barn: [{ id: 'yanque', name: '焰雀', el: 'fire', bond: 50 }],
        warBeast: 0,
        beastFedMonth: 100,
      }),
      15,
    );
    expect(
      regionLinkageView(toLegacyView(fireBeast), CONTENT, 'xisha').slots[0]!.options.find(
        (o) => o.id === 'beast',
      ),
    ).toMatchObject({ available: false });
    expect(run(fireBeast, 'do_floodrelief', ['beast']).events).toContainEqual(
      expect.objectContaining({ type: 'notice' }),
    );
  });
});
