import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTENT, CONTENT_VERSION } from '@wendao/content';
import {
  apply,
  cmdAdvanceXun,
  cmdCombatAction,
  cmdCombatWait,
  cmdCreate,
  cmdStart,
  cmdStartCombat,
  cmdWorldAction,
  createGame,
  cultivateOf,
  toLegacyView,
} from '@wendao/core';
import { computeScore } from '../src/lib/score.ts';
import { replayRun, type ReplayCommand } from '../src/lib/replay.ts';
import { auth, makeTestCtx, registerUser, type TestCtx } from './helpers.ts';

let ctx: TestCtx;
let token = '';
let replay: ReturnType<typeof replayRun>;
let commands: ReplayCommand[];
let requestId = 0;

const submit = (payload: Record<string, unknown>) =>
  ctx.app.inject({
    method: 'POST',
    url: '/runs',
    payload,
    headers: { ...auth(token), 'x-forwarded-for': `10.1.0.${++requestId}` },
  });

beforeAll(async () => {
  ctx = await makeTestCtx();
  token = (await registerUser(ctx, 'replay@example.com', '重放')).access;
  commands = [
    { name: 'create', args: { name: '重放道人', age: 16, cultivation: 'xian' } },
    { name: 'start' },
    { name: 'equip-skill', args: { id: 'zhiquan' } },
    { name: 'prepare-break', args: { kind: 'place', value: 'cave' } },
    { name: 'quench' },
    ...Array.from({ length: 312 }, () => ({ name: 'advance-xun', args: { n: 12 } })),
    { name: 'world-action', args: { name: 'do_die', args: [] } },
  ];
  replay = replayRun({
    seed: 'replay-seed',
    ending: 'fall',
    realm: 0,
    age: 120,
    commands,
  });
});

afterAll(async () => {
  await ctx.close();
});

describe('P4b 结局重放', () => {
  it('真实命令链结束并提交：verified、分数与 replayHash 均来自重放', async () => {
    const result = replay;
    expect(result.summary).toEqual({ ending: 'fall', realm: 0, age: 120 });
    expect(result.verified).toBe(true);
    expect(result.replayHash).toMatch(/^[0-9a-f]{16}$/);

    const res = await submit({ seed: 'replay-seed', ...result.summary, commands });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      ...result.summary,
      score: computeScore(result.summary),
      verified: true,
      replayHash: result.replayHash,
      contentVersion: result.contentVersion,
    });

    const mine = await ctx.app.inject({ method: 'GET', url: '/runs/mine', headers: auth(token) });
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toMatchObject({
      total: 1,
      runs: [
        {
          ...result.summary,
          score: computeScore(result.summary),
          verified: true,
          replayHash: result.replayHash,
        },
      ],
    });
  });

  it('ending/realm/age 任一被篡改均 409，且不写历史或榜单', async () => {
    const beforeMine = await ctx.app.inject({
      method: 'GET',
      url: '/runs/mine',
      headers: auth(token),
    });
    const beforeBoard = await ctx.app.inject({ method: 'GET', url: '/leaderboard' });
    const expected = replay.summary;

    for (const patch of [{ ending: 'ascend' }, { realm: 1 }, { age: 119 }]) {
      const res = await submit({ seed: 'replay-seed', ...expected, ...patch, commands });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({
        error: { code: 'REPLAY_MISMATCH', details: { expected } },
      });
      expect((res.json() as { error: { details: unknown } }).error.details).toEqual({ expected });
    }

    const afterMine = await ctx.app.inject({
      method: 'GET',
      url: '/runs/mine',
      headers: auth(token),
    });
    const afterBoard = await ctx.app.inject({ method: 'GET', url: '/leaderboard' });
    expect(afterMine.json()).toEqual(beforeMine.json());
    expect(afterBoard.json()).toEqual(beforeBoard.json());
  });

  it('战斗命令链可重放：开战、战斗动作与后续结局均来自同一命令历史', () => {
    const seed = 'combat-replay-seed';
    const options = { content: CONTENT, now: () => 0 };
    const commands: ReplayCommand[] = [
      { name: 'create', args: { name: '重放剑修', age: 16, cultivation: 'xian' } },
      { name: 'start' },
      { name: 'start-combat' },
    ];
    let state = apply(
      createGame({ seed, contentVersion: CONTENT_VERSION, now: 0 }),
      cmdCreate,
      {
        name: '重放剑修',
        age: 16,
        cultivation: 'xian',
      },
      options,
    ).state;
    state = apply(state, cmdStart, undefined, options).state;
    state = apply(state, cmdStartCombat, undefined, options).state;

    while (state.meta.phase === 'combat' && commands.length < 100) {
      commands.push({ name: 'combat-action', args: { sub: 'attack' } });
      state = apply(state, cmdCombatAction, { sub: 'attack' }, options).state;
      if (state.meta.phase !== 'combat') break;
      commands.push({ name: 'combat-wait' });
      state = apply(state, cmdCombatWait, undefined, options).state;
    }
    if (state.meta.phase === 'dying') {
      commands.push({ name: 'world-action', args: { name: 'do_die', args: ['close'] } });
      state = apply(state, cmdWorldAction, { name: 'do_die', args: ['close'] }, options).state;
    }
    if (state.meta.phase === 'play') {
      for (let i = 0; i < 312; i += 1) {
        commands.push({ name: 'advance-xun', args: { n: 12 } });
        state = apply(state, cmdAdvanceXun, { n: 12 }, options).state;
      }
      commands.push({ name: 'world-action', args: { name: 'do_die', args: [] } });
      state = apply(state, cmdWorldAction, { name: 'do_die', args: [] }, options).state;
    }

    const cultivate = cultivateOf(state);
    expect(cultivate).not.toBeNull();
    const summary = {
      ending: String(toLegacyView(state).endingId ?? 'fall'),
      realm: cultivate?.xRealm ?? 0,
      age: cultivate?.age ?? 0,
    };
    const result = replayRun({ seed, ...summary, commands });
    expect(result.summary).toEqual(summary);
    expect(result.verified).toBe(true);
  });

  it('未知命令：400 REPLAY_INVALID', async () => {
    const res = await submit({
      seed: 'replay-seed',
      ending: 'fall',
      realm: 0,
      age: 120,
      commands: [{ name: 'not-a-command' }],
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'REPLAY_INVALID' } });
  });

  it('命令链未结束：400 REPLAY_NOT_FINISHED', async () => {
    const res = await submit({
      seed: 'replay-seed',
      ending: 'fall',
      realm: 0,
      age: 16,
      commands: [{ name: 'create', args: { age: 16 } }, { name: 'start' }],
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'REPLAY_NOT_FINISHED' } });
  });

  it('超过 5000 条命令：400', async () => {
    const res = await submit({
      seed: 'replay-seed',
      ending: 'fall',
      realm: 0,
      age: 16,
      commands: Array.from({ length: 5001 }, () => ({ name: 'start' })),
    });
    expect(res.statusCode).toBe(400);
  });

  it('非法命令结构：400', async () => {
    const res = await submit({
      seed: 'replay-seed',
      ending: 'fall',
      realm: 0,
      age: 16,
      commands: [{ name: 'start', extra: true }],
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: { code: 'VALIDATION' } });
  });
});
