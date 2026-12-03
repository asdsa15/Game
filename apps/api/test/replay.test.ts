import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import type { Worker } from 'node:worker_threads';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
import { HttpError } from '../src/lib/errors.ts';
import { makeTokens } from '../src/lib/tokens.ts';
import {
  replayRun,
  replayRunAsync,
  type ReplayCommand,
  type ReplayResult,
  type ReplaySubmit,
} from '../src/lib/replay.ts';
import { registerRunRoutes } from '../src/routes/runs.ts';
import {
  auth,
  makeTestCtx,
  registerUser,
  TEST_SECRET,
  testConfig,
  type TestCtx,
} from './helpers.ts';

let ctx: TestCtx;
let token = '';
let userId = '';
let replay: ReturnType<typeof replayRun>;
let commands: ReplayCommand[];
let requestId = 0;

const submit = (payload: Record<string, unknown>) =>
  ctx.app.inject({
    method: 'POST',
    url: '/runs',
    payload,
    remoteAddress: `10.1.0.${++requestId}`,
    headers: auth(token),
  });

const replayInput = (overrides: Partial<ReplaySubmit> = {}): ReplaySubmit => ({
  seed: 'replay-seed',
  ...replay.summary,
  commands,
  ...overrides,
});

function controllableWorker() {
  const thread = new EventEmitter() as EventEmitter & {
    terminate: ReturnType<typeof vi.fn>;
  };
  thread.terminate = vi.fn(async () => 1);
  return thread;
}

beforeAll(async () => {
  ctx = await makeTestCtx();
  const registered = await registerUser(ctx, 'replay@example.com', '重放');
  token = registered.access;
  userId = registered.userId;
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

describe('@slow P4b 结局重放', () => {
  it('真实命令链结束并提交：verified、分数与 replayHash 均来自重放', async () => {
    const result = replay;
    expect(result.summary).toEqual({ ending: 'fall', realm: 0, age: 120 });
    expect(result.verified).toBe(true);
    expect(result.replayHash).toMatch(/^[0-9a-f]{64}$/);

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

  it('重复重放返回原行 200，同一用户只保留一条', async () => {
    const before = await ctx.app.inject({ method: 'GET', url: '/runs/mine', headers: auth(token) });
    const original = before.json().runs[0] as { id: string };
    const res = await submit({ seed: 'replay-seed', ...replay.summary, commands });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: original.id, replayHash: replay.replayHash });
    const after = await ctx.app.inject({ method: 'GET', url: '/runs/mine', headers: auth(token) });
    expect(after.json().total).toBe(1);
  });

  it('对象键顺序不改变 SHA-256 身份', () => {
    expect(replayRun(replayInput()).replayHash).toBe(replay.replayHash);
    const reordered = commands.map((command, index) =>
      index === 0
        ? { name: command.name, args: { cultivation: 'xian', age: 16, name: '重放道人' } }
        : command,
    );
    expect(
      replayRun({ seed: 'replay-seed', ...replay.summary, commands: reordered }).replayHash,
    ).toBe(replay.replayHash);
  });

  it('同状态不同 commands 不误合并', async () => {
    const reordered = commands.map((command, index) =>
      index === 0
        ? { name: command.name, args: { cultivation: 'xian', age: 16, name: '重放道人' } }
        : command,
    );
    const different = [
      reordered[0],
      { name: 'log', args: { text: 'different command history' } },
      ...reordered.slice(1),
    ];
    const otherReplay = replayRun({ seed: 'replay-seed', ...replay.summary, commands: different });
    expect(otherReplay.replayHash).not.toBe(replay.replayHash);
    const res = await submit({ seed: 'replay-seed', ...replay.summary, commands: different });
    expect(res.statusCode).toBe(201);
    expect(res.json().replayHash).toBe(otherReplay.replayHash);
    const mine = await ctx.app.inject({ method: 'GET', url: '/runs/mine', headers: auth(token) });
    expect(mine.json().total).toBe(2);
  });

  it('重放唯一性按用户隔离，不把另一账号的历史返回给当前身份', async () => {
    const other = await registerUser(ctx, 'replay-other@example.com', '另一账号');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/runs',
      remoteAddress: '10.2.0.1',
      headers: auth(other.access),
      payload: { seed: 'replay-seed', ...replay.summary, commands },
    });
    expect(res.statusCode).toBe(201);
    const original = await ctx.app.inject({
      method: 'GET',
      url: '/runs/mine',
      headers: auth(token),
    });
    expect(original.json().runs.map((row: { id: string }) => row.id)).not.toContain(res.json().id);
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

  it('旧版重复重放记录在升级时去重，保留最早一条', async () => {
    const schema = readFileSync(new URL('../db/001_init.sql', import.meta.url), 'utf8');
    const hash = 'legacy-duplicate-hash';
    await ctx.db.query('drop index runs_user_replay_uq');
    try {
      for (const [id, endedAt] of [
        ['00000000-0000-4000-8000-000000000001', '2026-01-01T00:00:00Z'],
        ['00000000-0000-4000-8000-000000000002', '2026-01-02T00:00:00Z'],
      ] as const) {
        await ctx.db.query(
          `insert into runs (id, user_id, seed, ending, realm, age, score, verified, replay_hash, ended_at)
           values ($1, $2, 'legacy-duplicate', 'fall', 0, 120, 1200, true, $3, $4)`,
          [id, userId, hash, endedAt],
        );
      }
      await ctx.pg.exec(schema);
      const rows = await ctx.db.query<{ id: string }>(
        'select id from runs where user_id = $1 and replay_hash = $2',
        [userId, hash],
      );
      expect(rows.rows.map((row) => row.id)).toEqual(['00000000-0000-4000-8000-000000000001']);
    } finally {
      await ctx.pg.exec(schema);
      await ctx.db.query('delete from runs where user_id = $1 and replay_hash = $2', [
        userId,
        hash,
      ]);
    }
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

describe('结局重放线程', () => {
  it('worker 结果与同步重放完全一致', async () => {
    const result = await replayRunAsync(replayInput());
    expect(result).toEqual(replay);
  });

  it('worker 错误在主线程重建为 HttpError，并保留状态/错误码/details', async () => {
    const cases: Array<{
      input: ReplaySubmit;
      status: number;
      code: string;
      details?: unknown;
    }> = [
      {
        input: replayInput({ commands: [{ name: 'not-a-command' }] }),
        status: 400,
        code: 'REPLAY_INVALID',
      },
      {
        input: replayInput({
          commands: [{ name: 'create', args: { age: 16 } }, { name: 'start' }],
        }),
        status: 400,
        code: 'REPLAY_NOT_FINISHED',
      },
      {
        input: replayInput({ age: 119 }),
        status: 409,
        code: 'REPLAY_MISMATCH',
        details: { expected: replay.summary },
      },
    ];

    for (const testCase of cases) {
      const pending = replayRunAsync(testCase.input);
      await expect(pending).rejects.toBeInstanceOf(HttpError);
      await expect(pending).rejects.toMatchObject({
        status: testCase.status,
        code: testCase.code,
        ...(testCase.details ? { details: testCase.details } : {}),
      });
    }
  });

  it('超时终止 worker 并返回 504/REPLAY_TIMEOUT', async () => {
    const thread = controllableWorker();
    const pending = replayRunAsync(replayInput(), {
      timeoutMs: 5,
      workerFactory: () => thread as unknown as Worker,
    });
    await expect(pending).rejects.toBeInstanceOf(HttpError);
    await expect(pending).rejects.toMatchObject({ status: 504, code: 'REPLAY_TIMEOUT' });
    expect(thread.terminate).toHaveBeenCalledOnce();
  });

  it('worker 启动异常映射为 503，不产生未处理错误', async () => {
    const pending = replayRunAsync(replayInput(), {
      workerFactory: () => {
        throw new Error('cannot start worker');
      },
    });
    await expect(pending).rejects.toMatchObject({ status: 503, code: 'REPLAY_WORKER_ERROR' });
  });

  it('worker error/提前退出均映射为 503，并执行清理', async () => {
    const errored = controllableWorker();
    const errorPending = replayRunAsync(replayInput(), {
      workerFactory: () => {
        queueMicrotask(() => errored.emit('error', new Error('worker crashed')));
        return errored as unknown as Worker;
      },
    });
    await expect(errorPending).rejects.toMatchObject({ status: 503, code: 'REPLAY_WORKER_ERROR' });
    expect(errored.terminate).toHaveBeenCalledOnce();

    const exited = controllableWorker();
    const exitPending = replayRunAsync(replayInput(), {
      workerFactory: () => {
        queueMicrotask(() => exited.emit('exit', 7));
        return exited as unknown as Worker;
      },
    });
    await expect(exitPending).rejects.toMatchObject({ status: 503, code: 'REPLAY_WORKER_ERROR' });
    expect(exited.terminate).toHaveBeenCalledOnce();
  });

  it('/runs 同时只允许一个重放，超出立即 429 且释放后可重试', async () => {
    const concurrentUser = await registerUser(ctx, 'replay-concurrent@example.com', '并发重放');
    const app = Fastify();
    app.setErrorHandler((err, _req, reply) => {
      if (err instanceof HttpError) {
        return reply.code(err.status).send({
          error: { code: err.code, message: err.message, details: err.details },
        });
      }
      throw err;
    });
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let finishFirst!: () => void;
    let calls = 0;
    const replayRunner = vi.fn((): Promise<ReplayResult> => {
      calls += 1;
      if (calls === 1) {
        markStarted();
        return new Promise((resolve) => {
          finishFirst = () => resolve(replay);
        });
      }
      return Promise.resolve(replay);
    });
    registerRunRoutes(
      app,
      {
        config: testConfig,
        db: ctx.db,
        tokens: makeTokens(TEST_SECRET, testConfig.accessTtl),
      },
      { replayRunner },
    );
    await app.ready();

    try {
      const first = app.inject({
        method: 'POST',
        url: '/runs',
        payload: replayInput(),
        headers: auth(concurrentUser.access),
      });
      await started;
      const busy = await app.inject({
        method: 'POST',
        url: '/runs',
        payload: replayInput(),
        headers: auth(concurrentUser.access),
      });
      expect(busy.statusCode).toBe(429);
      expect(busy.json()).toMatchObject({ error: { code: 'REPLAY_BUSY' } });

      finishFirst();
      expect((await first).statusCode).toBe(201);
      const retry = await app.inject({
        method: 'POST',
        url: '/runs',
        payload: replayInput(),
        headers: auth(concurrentUser.access),
      });
      expect(retry.statusCode).toBe(200);
      expect(replayRunner).toHaveBeenCalledTimes(2);
    } finally {
      if (finishFirst) finishFirst();
      await app.close();
    }
  });

  it('zhengjue/mojue 已登记：POST /runs 过白名单并计入服务端档位', async () => {
    const factionUser = await registerUser(ctx, 'replay-zhengjue@example.com', '正道誓');
    const factionHashes: Record<string, string> = {
      zhengjue: 'a'.repeat(64),
      mojue: 'b'.repeat(64),
    };
    for (const [ending, bonus] of [
      ['zhengjue', 1200],
      ['mojue', 800],
    ] as const) {
      const factionResult: ReplayResult = {
        ...replay,
        summary: { ending, realm: 3, age: 210 },
        replayHash: factionHashes[ending],
      };
      const app = Fastify();
      app.setErrorHandler((err, _req, reply) => {
        if (err instanceof HttpError) {
          return reply.code(err.status).send({
            error: { code: err.code, message: err.message, details: err.details },
          });
        }
        throw err;
      });
      registerRunRoutes(
        app,
        {
          config: testConfig,
          db: ctx.db,
          tokens: makeTokens(TEST_SECRET, testConfig.accessTtl),
        },
        { replayRunner: async () => factionResult },
      );
      await app.ready();
      try {
        const res = await app.inject({
          method: 'POST',
          url: '/runs',
          payload: {
            seed: 'faction-seed',
            ending,
            realm: 3,
            age: 210,
            commands,
          },
          headers: auth(factionUser.access),
        });
        expect(res.statusCode).not.toBe(400);
        expect(res.statusCode).toBe(201);
        expect(res.json()).toMatchObject({
          ending,
          verified: true,
          score: 3 * 1000 + 210 * 10 + bonus,
        });
      } finally {
        await app.close();
      }
    }
  });
});
