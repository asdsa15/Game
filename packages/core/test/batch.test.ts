import { describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '../../content/src/index.ts';
import fixture from '../../sim/fixtures/economy-heavy.json' with { type: 'json' };
import {
  apply,
  cmdWorldAction,
  migrateState,
  toLegacyView,
  type CmdCtx,
  type GameState,
} from '../src/index.ts';
import type { BatchResult } from '../src/rules/batch.ts';
import { cmdEquipSwap, cmdFeedBatch } from '../src/commands/world/companions.ts';
import { cmdRefineBatch } from '../src/commands/world/index.ts';

function fresh(overrides: Record<string, unknown> = {}): GameState {
  return migrateState(
    { ...(fixture.state as Record<string, unknown>), ...overrides },
    { contentVersion: CONTENT_VERSION, savedAt: 0, from: 'legacy/bare', seed: '42' },
  );
}

function runRule(state: GameState, fn: (ctx: CmdCtx) => BatchResult) {
  let result!: BatchResult;
  const applied = apply(
    state,
    (ctx) => {
      result = fn(ctx);
    },
    undefined,
    { content: CONTENT, now: () => 0 },
  );
  return { result, state: applied.state, events: applied.events };
}

const beasts = [
  { id: 'fox', name: '狐妖', bond: 60 },
  { id: 'wolf', name: '狼妖', bond: 50 },
];

describe('G8 批量操作', () => {
  it('批量喂养部分失败不阻止有效项', () => {
    const { result, state } = runRule(fresh({ barn: beasts, stones: 120 }), (ctx) =>
      cmdFeedBatch(ctx, { ids: ['fox', 'missing'] }),
    );
    expect(result).toEqual({ ok: 1, fail: [{ id: 'missing', reason: '没有这头灵兽' }] });
    expect(toLegacyView(state).stones).toBe(0);
    expect((toLegacyView(state).barn as Record<string, unknown>[])[0]?.bond).toBe(66);
    expect((toLegacyView(state).barn as Record<string, unknown>[])[1]?.bond).toBe(50);
  });

  it('批量喂养按顺序预留灵石，后续不足单项失败', () => {
    const { result } = runRule(fresh({ barn: beasts, stones: 120 }), (ctx) =>
      cmdFeedBatch(ctx, { ids: ['fox', 'wolf'] }),
    );
    expect(result.ok).toBe(1);
    expect(result.fail).toEqual([{ id: 'wolf', reason: '灵石不足 120' }]);
  });

  it('批量炼制预校验材料，只执行可完成次数', () => {
    const { result, state } = runRule(
      fresh({
        bagMat: { lanyouCao: 2, buqiCao: 1 },
        bag: {},
        craft: { dan: 0 },
        xun: 0,
      }),
      (ctx) => cmdRefineBatch(ctx, { recipeId: 'dan_huichun', n: 3 }),
    );
    expect(result).toEqual({ ok: 1, fail: [{ id: 'dan_huichun', reason: '材料不足' }] });
    expect(toLegacyView(state).bagMat).toMatchObject({ lanyouCao: 1, buqiCao: 0 });
    expect(state.meta.xun).toBe(1);
  });

  it('无效丹方与数量均零写入', () => {
    const state = fresh({ bagMat: { lanyouCao: 9, buqiCao: 9 } });
    const before = structuredClone(state);
    expect(
      runRule(state, (ctx) => cmdRefineBatch(ctx, { recipeId: 'missing', n: 2 })).result.ok,
    ).toBe(0);
    expect(
      runRule(state, (ctx) => cmdRefineBatch(ctx, { recipeId: 'dan_huichun', n: 1.5 })).result
        .fail[0]?.reason,
    ).toBe('数量须为正整数');
    expect(state).toEqual(before);
  });

  it('法宝换位复用槽位规则且失败不破坏原装备', () => {
    const state = fresh({ arts: ['qingyezhou', 'guixibao'], equipped: { body: 'guixibao' } });
    const ok = runRule(state, (ctx) => cmdEquipSwap(ctx, { slot: 'move', id: 'qingyezhou' }));
    expect(ok.result).toEqual({ ok: 1, fail: [] });
    expect(toLegacyView(ok.state).equipped).toEqual({ body: 'guixibao', move: 'qingyezhou' });
    const bad = runRule(state, (ctx) => cmdEquipSwap(ctx, { slot: 'atk', id: 'qingyezhou' }));
    expect(bad.result.ok).toBe(0);
    expect(toLegacyView(bad.state).equipped).toEqual({ body: 'guixibao' });
  });

  it('命令 wrapper 注册并只发汇总 notice', () => {
    const result = apply(
      fresh({ barn: beasts, stones: 120 }),
      cmdWorldAction,
      {
        name: 'do_feed_batch',
        args: ['fox', 'missing'],
      },
      { content: CONTENT },
    );
    expect(result.events.filter((event) => event.type === 'notice')).toEqual([
      { type: 'notice', text: '批量喂养：成功 1，失败 1', cls: 'danger' },
    ]);
  });
});
