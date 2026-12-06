import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, type GameState } from '@wendao/core';
import { api, ApiError, type SaveDetail } from '../api';
import { CONTENT_VERSION } from '@wendao/content';
import { CLOUD_SLOT, createCloudSync, type CloudSyncMetric } from './cloud-sync';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: { ...actual.api, getSave: vi.fn(), putSave: vi.fn() },
  };
});

const getSave = vi.mocked(api.getSave);
const putSave = vi.mocked(api.putSave);

function makeState(): GameState {
  return createGame({ seed: 'metric-seed', contentVersion: CONTENT_VERSION });
}

function makeSync(
  overrides: {
    hasUser?: () => boolean;
    onMetric?: (m: CloudSyncMetric) => void;
    /** 显式传入快照：比对类用例必须与云端 detail 用同一份，否则同 seed 也不保证逐字节相等。 */
    state?: GameState;
  } = {},
) {
  const metrics: CloudSyncMetric[] = [];
  const state = overrides.state ?? makeState();
  const sync = createCloudSync({
    getState: () => state,
    getCommands: () => [],
    hasUser: overrides.hasUser ?? (() => true),
    onRestore: () => true,
    getLocalRevision: () => 1,
    onMetric:
      overrides.onMetric ??
      ((metric) => {
        metrics.push(metric);
      }),
  });
  return { sync, metrics, state };
}

function detail(version: number, state: GameState): SaveDetail {
  return {
    slot: CLOUD_SLOT,
    version,
    contentVersion: CONTENT_VERSION,
    seed: state.meta.seed,
    meta: {},
    updatedAt: '2026-12-02T00:00:00.000Z',
    state: state as unknown as Record<string, unknown>,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  putSave.mockResolvedValue({
    slot: CLOUD_SLOT,
    version: 1,
    updatedAt: '2026-12-02T00:00:00.000Z',
    created: true,
  });
});

describe('云同步健康度量', () => {
  it('同步成功后上报 success，并带非负耗时', async () => {
    getSave.mockRejectedValue(new ApiError(404, { code: 'SAVE_NOT_FOUND', message: '暂无存档' }));
    const { sync, metrics } = makeSync();
    await expect(sync.syncNow()).resolves.toBe(true);
    expect(metrics).toHaveLength(1);
    expect(metrics[0]).toMatchObject({ outcome: 'success', phase: 'sync', status: 0 });
    expect(metrics[0]!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('409 冲突上报 conflict 与状态码', async () => {
    getSave.mockResolvedValue(detail(1, makeState()));
    putSave.mockRejectedValue(new ApiError(409, { code: 'VERSION_CONFLICT', message: '冲突' }));
    const { sync, metrics } = makeSync();
    await expect(sync.syncNow()).resolves.toBe(false);
    expect(metrics[0]).toMatchObject({ outcome: 'conflict', phase: 'sync', status: 409 });
    expect(sync.status.value).toBe('conflict');
  });

  it('瞬时故障上报 error 与状态码', async () => {
    getSave.mockResolvedValue(detail(1, makeState()));
    putSave.mockRejectedValue(new ApiError(503, { code: 'UNAVAILABLE', message: '稍后再试' }));
    const { sync, metrics } = makeSync();
    await sync.syncNow();
    expect(metrics[0]).toMatchObject({ outcome: 'error', phase: 'sync', status: 503 });
  });

  it('未登录时不产生任何度量', async () => {
    const { sync, metrics } = makeSync({ hasUser: () => false });
    await expect(sync.syncNow()).resolves.toBe(false);
    expect(metrics).toHaveLength(0);
  });

  it('onMetric 抛错不影响同步结果', async () => {
    getSave.mockRejectedValue(new ApiError(404, { code: 'SAVE_NOT_FOUND', message: '暂无存档' }));
    const { sync } = makeSync({
      onMetric: () => {
        throw new Error('metric sink broken');
      },
    });
    await expect(sync.syncNow()).resolves.toBe(true);
    expect(sync.status.value).toBe('success');
  });

  it('冷启 404 → 交棒给 syncNow 时只记一条，避免重复计样本', async () => {
    getSave.mockRejectedValue(new ApiError(404, { code: 'SAVE_NOT_FOUND', message: '暂无存档' }));
    const { sync, metrics } = makeSync();
    await sync.bootstrap(() => undefined);
    const phases = metrics.map((metric) => metric.phase);
    expect(phases).toEqual(['sync']);
  });

  it('bootstrap 比对到相同存档时上报 bootstrap 相位的 success', async () => {
    const state = makeState();
    getSave.mockResolvedValue(detail(3, state));
    const { sync, metrics } = makeSync({ state });
    await sync.bootstrap(() => undefined);
    expect(metrics).toHaveLength(1);
    expect(metrics[0]).toMatchObject({ outcome: 'success', phase: 'bootstrap', status: 0 });
  });

  it('loadCloud 上报 load 相位', async () => {
    const state = makeState();
    getSave.mockResolvedValue(detail(2, state));
    const { sync, metrics } = makeSync({ state });
    await expect(sync.loadCloud()).resolves.toBe(true);
    expect(metrics[0]).toMatchObject({ outcome: 'success', phase: 'load', status: 0 });
  });

  it('invalidate 会中止在途写请求，避免旧请求继续落库', async () => {
    let signal: AbortSignal | undefined;
    getSave.mockResolvedValue(detail(1, makeState()));
    putSave.mockImplementation((_slot, _save, _version, requestSignal) => {
      signal = requestSignal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }) as never;
    });
    const { sync } = makeSync();
    const running = sync.syncNow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(signal).toBeDefined();

    sync.invalidate();
    await expect(running).resolves.toBe(false);
    expect(signal?.aborted).toBe(true);
  });

  it('云请求超时后释放同步状态，不会永久停在 syncing', async () => {
    vi.useFakeTimers();
    getSave.mockResolvedValue(detail(1, makeState()));
    putSave.mockImplementation((_slot, _save, _version, signal) => {
      return new Promise((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => reject(new DOMException('timeout', 'TimeoutError')),
          { once: true },
        );
      }) as never;
    });
    const { sync } = makeSync();
    const running = sync.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.status.value).toBe('syncing');

    await vi.advanceTimersByTimeAsync(15_000);
    await expect(running).resolves.toBe(false);
    expect(sync.status.value).toBe('error');
    vi.useRealTimers();
  });

  it('invalidate 掉的旧代不上报（半程没有结局）', async () => {
    let rejectPut!: (error: unknown) => void;
    const blocked = new Promise((_resolve, reject) => {
      rejectPut = reject;
    });
    getSave.mockResolvedValue(detail(1, makeState()));
    putSave.mockImplementation(() => blocked as never);
    const { sync, metrics } = makeSync();
    const running = sync.syncNow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(putSave).toHaveBeenCalled();
    sync.invalidate();
    rejectPut(new ApiError(500, { code: 'BOOM', message: '炸了' }));
    await running;
    expect(metrics).toHaveLength(0);
  });
});
