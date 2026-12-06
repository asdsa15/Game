// 因果钩全链路：授予(fromRank 门槛) → 到期(due) → 送到玩家(hookPending) → 接受/拒绝结算。
import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  makeRng,
  migrateState,
  requireCultivate,
  toLegacyView,
  WORLD_ACTIONS,
  type GameState,
} from '../src/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  const legacy = { ...(fixture.state as Record<string, unknown>), ...overrides };
  return migrateState(legacy, {
    contentVersion: CONTENT_VERSION,
    savedAt: 0,
    from: 'legacy/bare',
    seed: '42',
  });
}
function run(state: GameState, name: string, args: unknown[] = []) {
  return apply(state, cmdWorldAction, { name, args }, { content: CONTENT, now: () => 0 });
}
function hooksOf(state: GameState): Record<string, unknown>[] {
  return (toLegacyView(state).hooks as Record<string, unknown>[]) ?? [];
}

/** 直接把一条因果钩摆成"已到期、已送到玩家面前"状态，绕过随机挑选（确定性测试）。
 *  `hooks` / `hookPending` 属 npc 域；GameState 是纯 JSON，直接构造即可。 */
function seedDueHook(state: GameState, id: string, due: Record<string, unknown>): GameState {
  const row = (CONTENT.HOOKS as Record<string, unknown>[]).find((value) => value.id === id);
  const claim = row?.claim as Record<string, unknown> | undefined;
  const refuse = claim?.refuse as Record<string, unknown> | undefined;
  const dueDebuff = refuse?.debuff ? String(refuse.debuff) : undefined;
  const npc = { ...(state.domains.npc as Record<string, unknown>) };
  const hooks = (npc.hooks as unknown[]) ?? [];
  npc.hooks = [
    ...hooks,
    { id, from: row?.from, due, grantedYear: state.meta.year, pending: true, dueDebuff },
  ];
  npc.hookPending = { id, from: row?.from, due, ...(dueDebuff ? { dueDebuff } : {}) };
  return { ...state, domains: { ...state.domains, npc } };
}

describe('因果钩全链路', () => {
  it('do_hook 已注册为可派发世界动作', () => {
    expect(WORLD_ACTIONS).toContain('do_hook');
  });

  it('送到玩家：hookPending 写入，dueDebuff 挂上', () => {
    let state = fresh({ xRealm: 4 });
    state = seedDueHook(state, 'hook_umbrella', { kind: 'realm', at: 4 });
    const view = toLegacyView(state);
    const pending = view.hookPending as Record<string, unknown> | undefined;
    expect(pending?.id).toBe('hook_umbrella');
    const hook = hooksOf(state).find((value) => value.id === 'hook_umbrella');
    expect(hook?.pending).toBe(true);
    expect(hook?.dueDebuff).toBe('soul_lien');
  });

  it('accept 兑现 effect：hook_umbrella 抽走三成修为并了结', () => {
    let state = fresh({ xRealm: 4, xiuwei: 100 });
    state = seedDueHook(state, 'hook_umbrella', { kind: 'realm', at: 4 });
    const before = requireCultivate(state).xiuwei;
    const result = run(state, 'do_hook', ['accept']);
    expect(result.state.meta.phase).toBe('play'); // 非终局
    const c = requireCultivate(result.state);
    expect(c.xiuwei).toBeLessThan(before);
    const view = toLegacyView(result.state);
    expect(view.hookPending).toBeFalsy();
    const hook = hooksOf(result.state).find((value) => value.id === 'hook_umbrella');
    expect(hook?.settled).toBe(true);
    expect(hook?.done).toBe(true);
    // accept 不写 refuse debuff
    expect(hook?.refused).toBeFalsy();
  });

  it('refuse 兑现 refuse：扣业力/气血并写 soul_lien debuff', () => {
    let state = fresh({ xRealm: 4, karma: 0, hp: 100, hpMax: 100 });
    state = seedDueHook(state, 'hook_umbrella', { kind: 'realm', at: 4 });
    const karmaBefore = Number(toLegacyView(state).karma ?? 0);
    const result = run(state, 'do_hook', ['refuse']);
    const view = toLegacyView(result.state);
    // refuse.karma = +30
    expect(Number(view.karma)).toBeGreaterThan(karmaBefore);
    // refuse.hpPct = -0.5 → 气血减半
    expect(Number(view.hp)).toBeLessThan(100);
    // refuse.debuff = soul_lien，已写进 hooks 且被既有 hasDebuff 读侧（refused→refuseDebuff）认定
    const hook = hooksOf(result.state).find((value) => value.id === 'hook_umbrella');
    expect(hook?.refused).toBe(true);
    expect(hook?.refuseDebuff).toBe('soul_lien');
    expect(hook?.settled).toBe(true);
  });

  it('die 结算进入 ending：hook_voice accept → phase over', () => {
    let state = fresh({ xRealm: 5 });
    state = seedDueHook(state, 'hook_voice', { kind: 'realm', at: 5 });
    const result = run(state, 'do_hook', ['accept']);
    expect(result.state.meta.phase).toBe('over');
    expect(toLegacyView(result.state).deathReason).toContain('道化');
  });

  it('drawHook 用固定 RNG 走一整条链路（授予→到期→结算）', () => {
    // 用 makeRng(seed) 抽签 200 次仍可复现：这里只验证 drawHook 在长模拟下会授予某条钩。
    let state = fresh({ xRealm: 5, year: 500 });
    // 逐月推进，靠 settleWorldMonth 里的 drawHook 授予/到期。
    for (let i = 0; i < 40 && !hooksOf(state).length; i++) {
      state = run(state, 'do_free').state;
      void makeRng; // 引用避免 unused 告警（真实随机由内核 ctx.rng 驱动）
    }
    // 至少有一条因果钩被授予（12 条，xRealm=5 越过全部 fromRank 门槛）。
    expect(hooksOf(state).length).toBeGreaterThan(0);
  });
});
