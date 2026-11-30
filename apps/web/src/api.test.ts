import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, hasToken, setToken, tryRefresh } from './api';

const flushPromises = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

afterEach(() => {
  setToken('');
  vi.unstubAllGlobals();
});

describe('api refresh', () => {
  it('并发 401 共用一次刷新，并用新令牌重试各自请求', async () => {
    setToken('expired');
    let resolveRefresh!: (response: Response) => void;
    const refreshing = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    let meCalls = 0;
    let saveCalls = 0;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const path = String(input);
      if (path === '/auth/refresh') return refreshing;
      if (path === '/me' && meCalls++ === 0) return new Response('{}', { status: 401 });
      if (path === '/saves' && saveCalls++ === 0) return new Response('{}', { status: 401 });
      if (path === '/me') {
        return Response.json({ user: { id: 'u1' } });
      }
      return Response.json({ saves: [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = api.me();
    const second = api.listSaves();
    await flushPromises();
    expect(fetchMock.mock.calls.filter(([path]) => String(path) === '/auth/refresh')).toHaveLength(
      1,
    );

    resolveRefresh(Response.json({ accessToken: 'renewed' }));
    await expect(first).resolves.toMatchObject({ user: { id: 'u1' } });
    await expect(second).resolves.toEqual({ saves: [] });
    expect(fetchMock.mock.calls.filter(([path]) => String(path) === '/auth/refresh')).toHaveLength(
      1,
    );
    const retried = fetchMock.mock.calls.filter(([path]) => String(path) === '/me')[1];
    expect(new Headers(retried?.[1]?.headers).get('authorization')).toBe('Bearer renewed');
  });

  it('共享刷新失败后只清理一次令牌，所有并发请求都正常返回 401', async () => {
    setToken('expired');
    let rejectRefresh!: (error: Error) => void;
    const refreshing = new Promise<Response>((_resolve, reject) => {
      rejectRefresh = reject;
    });
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const path = String(input);
      if (path === '/auth/refresh') return refreshing;
      return new Response('{}', { status: 401 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pending = [api.me(), api.listSaves(), api.myRuns()];
    await flushPromises();
    rejectRefresh(new Error('offline'));
    const results = await Promise.allSettled(pending);
    expect(results).toHaveLength(3);
    for (const result of results) {
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') {
        expect(result.reason).toBeInstanceOf(ApiError);
        expect(result.reason.status).toBe(401);
      }
    }
    expect(hasToken()).toBe(false);
    expect(fetchMock.mock.calls.filter(([path]) => String(path) === '/auth/refresh')).toHaveLength(
      1,
    );
  });

  it('刷新网络异常不会逃逸，完成后允许下一次重新刷新', async () => {
    setToken('expired');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ accessToken: 'renewed' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(tryRefresh()).resolves.toBe(false);
    expect(hasToken()).toBe(false);
    await expect(tryRefresh()).resolves.toBe(true);
    expect(hasToken()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
