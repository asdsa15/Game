import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cloudMetricToObs,
  createObservability,
  obsPanelError,
  OBS_KINDS,
  type ObsBatch,
  type ObsEventTarget,
} from './observability';

/** 假 window：只实现 addEventListener/removeEventListener，便于断言解绑。 */
function fakeTarget(): ObsEventTarget & {
  emit: (type: string, event: unknown) => void;
  size: () => number;
} {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type, event) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
    size() {
      return [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
    },
  };
}

/** 默认放行的观测实例：只把批次收进数组，避免真联网。 */
function makeObs(overrides: Parameters<typeof createObservability>[0] = {}) {
  const batches: ObsBatch[] = [];
  const obs = createObservability({
    post: async (batch) => {
      batches.push(batch);
    },
    gate: () => true,
    contentVersion: () => '6.2.0',
    clientId: () => 'client-1',
    ...overrides,
  });
  return { obs, batches };
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('观测模块：默认静默', () => {
  it('未 install 时计数是空操作，不产生批次也不抛错', async () => {
    const { obs, batches } = makeObs();
    obs.count('copy.fallback', { reason: 'missing-key', key: 'btn.act' });
    await obs.flush();
    expect(obs.enabled).toBe(false);
    expect(obs.stats().observed).toBe(0);
    expect(batches).toHaveLength(0);
  });

  it('reset 后统计清零，窗口清空', () => {
    const { obs } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    obs.count('art.missing', { key: 'ui_banner_xingshi' });
    expect(obs.stats()).toMatchObject({ observed: 1, pending: 1 });
    obs.reset();
    expect(obs.stats()).toMatchObject({ observed: 0, dropped: 0, pending: 0 });
  });
});

describe('观测模块：聚合与批量阈值', () => {
  it('同键聚合成一条并累加 count', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    for (let i = 0; i < 3; i += 1)
      obs.count('copy.fallback', { reason: 'missing-key', key: 'btn.act' });
    expect(obs.snapshot()).toHaveLength(1);
    expect(obs.snapshot()[0]).toMatchObject({ kind: 'copy.fallback', count: 3 });
    await obs.flush();
    expect(batches[0]?.entries).toHaveLength(1);
    expect(batches[0]?.entries[0]?.count).toBe(3);
  });

  it('不同键分开聚合', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    obs.count('copy.fallback', { reason: 'missing-key', key: 'a' });
    obs.count('copy.fallback', { reason: 'missing-key', key: 'b' });
    obs.count('copy.fallback', { reason: 'empty-text', key: 'a' });
    await obs.flush();
    expect(batches[0]?.entries).toHaveLength(3);
  });

  it('达到阈值立即冲刷，不等定时器', async () => {
    const { obs, batches } = makeObs({ maxEntries: 2 });
    obs.setEnabled(true);
    obs.count('copy.fallback', { key: 'a' });
    expect(batches).toHaveLength(0);
    obs.count('art.missing', { key: 'b' });
    await obs.flush(); // 阈值已触发冲刷，这里只等微任务排空
    expect(batches).toHaveLength(1);
    expect(batches[0]?.entries).toHaveLength(2);
  });

  it('聚合键超上限后丢弃新的，并计入 dropped', async () => {
    const { obs } = makeObs({ maxEntries: 99, maxKeys: 2 });
    obs.setEnabled(true);
    obs.count('copy.fallback', { key: 'a' });
    obs.count('copy.fallback', { key: 'b' });
    obs.count('copy.fallback', { key: 'c' });
    expect(obs.stats()).toMatchObject({ observed: 2, dropped: 1, pending: 2 });
  });

  it('定时器到点冲刷', async () => {
    vi.useFakeTimers();
    const { obs, batches } = makeObs({ maxEntries: 99, flushIntervalMs: 5000 });
    obs.setEnabled(true);
    obs.count('panel.error', { key: 'BagPanel' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(batches).toHaveLength(1);
  });
});

describe('观测模块：失败不影响主流程', () => {
  it('上报抛错时 flush 不 reject，也不重试', async () => {
    const post = vi.fn(async () => {
      throw new Error('network down');
    });
    const onError = vi.fn();
    const { obs } = makeObs({ maxEntries: 99, post, onError });
    obs.setEnabled(true);
    obs.count('web.error', { reason: 'TypeError', message: 'x is undefined' });
    await expect(obs.flush()).resolves.toBeUndefined();
    expect(post).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    // 失败后窗口已清空：不堆积、不重试。
    await obs.flush();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('gate 抛错按"不上报"处理，且不抛给调用方', async () => {
    const onError = vi.fn();
    const post = vi.fn(async () => undefined);
    const { obs } = makeObs({
      maxEntries: 99,
      post,
      onError,
      gate: () => {
        throw new Error('gate broke');
      },
    });
    obs.setEnabled(true);
    obs.count('web.error', { message: 'boom' });
    await expect(obs.flush()).resolves.toBeUndefined();
    expect(post).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });

  it('未登录/离线时只计数不上报', async () => {
    const post = vi.fn(async () => undefined);
    const { obs } = makeObs({ maxEntries: 99, post, gate: () => false });
    obs.setEnabled(true);
    obs.count('web.rejection', { message: 'offline' });
    expect(obs.stats().observed).toBe(1);
    await obs.flush();
    expect(post).not.toHaveBeenCalled();
  });

  it('并发 flush 只发一批', async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const post = vi.fn(async () => {
      await blocked;
    });
    const { obs } = makeObs({ maxEntries: 99, post });
    obs.setEnabled(true);
    obs.count('copy.fallback', { key: 'a' });
    const first = obs.flush();
    const second = obs.flush();
    release();
    await Promise.all([first, second]);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('观测模块：脱敏与截断', () => {
  it('消息抹掉邮箱与长令牌，并截断到 200 字', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    obs.count('web.error', {
      message: `fail ${'a'.repeat(300)} mail someone@example.com token ${'k'.repeat(40)}`,
    });
    await obs.flush();
    const message = batches[0]!.entries[0]!.message;
    expect(message).not.toContain('@example.com');
    expect(message).toContain('[mail]');
    expect(message).toContain('[token]');
    expect([...message].length).toBeLessThanOrEqual(200);
  });

  it('换行被压成一行的日志文本', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    obs.count('web.error', { message: 'line1\nline2\tline3' });
    await obs.flush();
    expect(batches[0]!.entries[0]!.message).toBe('line1 line2 line3');
  });
});

describe('观测模块：全局错误捕获', () => {
  it('window.error 计入 web.error，且带上文件名与行号', async () => {
    const target = fakeTarget();
    const { obs, batches } = makeObs({ maxEntries: 99 });
    const uninstall = obs.install(target);
    target.emit('error', {
      message: 'Cannot read properties of undefined',
      filename: 'https://host/assets/index-abc.js?v=1',
      lineno: 42,
      error: new TypeError('Cannot read properties of undefined'),
    });
    await obs.flush();
    expect(batches[0]!.entries[0]).toMatchObject({
      kind: 'web.error',
      reason: 'TypeError',
      source: 'index-abc.js:42',
    });
    uninstall();
  });

  it('unhandledrejection 计入 web.rejection', async () => {
    const target = fakeTarget();
    const { obs, batches } = makeObs({ maxEntries: 99 });
    const uninstall = obs.install(target);
    target.emit('unhandledrejection', { reason: new Error('async boom') });
    target.emit('unhandledrejection', { reason: 'plain reason' });
    await obs.flush();
    const kinds = batches[0]!.entries.map((entry) => entry.kind);
    expect(kinds).toEqual(['web.rejection', 'web.rejection']);
    expect(batches[0]!.entries[0]!.message).toContain('async boom');
    uninstall();
  });

  it('资源加载失败的 error 事件（无 message）不计入脚本错误', async () => {
    const target = fakeTarget();
    const { obs } = makeObs({ maxEntries: 99 });
    const uninstall = obs.install(target);
    target.emit('error', { target: { tagName: 'IMG' } });
    expect(obs.stats().observed).toBe(0);
    uninstall();
  });

  it('解绑后不再收事件，且回到静默', async () => {
    const target = fakeTarget();
    const { obs } = makeObs({ maxEntries: 99 });
    const uninstall = obs.install(target);
    expect(target.size()).toBe(3);
    uninstall();
    expect(target.size()).toBe(0);
    expect(obs.enabled).toBe(false);
    target.emit('error', { message: 'after uninstall' });
    expect(obs.stats().observed).toBe(0);
  });
});

describe('观测模块：契约与表现层钩子', () => {
  it('类别清单与服务端保持一致（顺序与内容都比对）', () => {
    // 服务端 routes/analytics.ts 的 OBS_KINDS 必须与此完全一致，
    // 否则客户端新增类别会被整批 400 拒掉。
    expect([...OBS_KINDS]).toEqual([
      'web.error',
      'web.rejection',
      'copy.fallback',
      'art.missing',
      'panel.error',
      'cloud.sync',
    ]);
  });

  it('云同步度量：none 不产生样本，其余带时延与结局', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    cloudMetricToObs({ outcome: 'none', durationMs: 0, phase: 'sync', status: 0 }, obs);
    expect(obs.stats().observed).toBe(0);
    cloudMetricToObs({ outcome: 'conflict', durationMs: 812, phase: 'sync', status: 409 }, obs);
    await obs.flush();
    expect(batches[0]!.entries[0]).toMatchObject({
      kind: 'cloud.sync',
      reason: 'sync',
      outcome: 'conflict',
      count: 1,
      durationMsTotal: 812,
      durationMsMax: 812,
    });
  });

  it('云同步度量累计时延总量与最大值', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99 });
    obs.setEnabled(true);
    cloudMetricToObs({ outcome: 'success', durationMs: 100, phase: 'sync', status: 0 }, obs);
    cloudMetricToObs({ outcome: 'success', durationMs: 300, phase: 'sync', status: 0 }, obs);
    await obs.flush();
    expect(batches[0]!.entries[0]).toMatchObject({
      count: 2,
      durationMsTotal: 400,
      durationMsMax: 300,
    });
  });

  it('阈值触发的自动冲刷可被等待（不产生未处理拒绝）', async () => {
    const post = vi.fn(async () => {
      throw new Error('ignored');
    });
    const { obs } = makeObs({ maxEntries: 1, post, onError: () => undefined });
    obs.setEnabled(true);
    obs.count('panel.error', { key: 'BagPanel' });
    await obs.flush();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('面板错误钩子带面板名', async () => {
    const { obs, batches } = makeObs({ maxEntries: 99, onError: () => undefined });
    obs.setEnabled(true);
    obsPanelError('BagPanel', new Error('chunk load failed'), obs);
    await obs.flush();
    expect(batches[0]!.entries[0]).toMatchObject({
      kind: 'panel.error',
      key: 'BagPanel',
      reason: 'async-load',
    });
  });
});
