import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { api, ApiError, tryRefresh, type User } from '../api';
import { useSession } from './session';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      me: vi.fn(),
    },
    tryRefresh: vi.fn(),
  };
});

const user: User = {
  id: 'u1',
  email: 'a@b.c',
  nickname: '道友',
  role: 'player',
  createdAt: '',
};
const flushPromises = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

/** 离线道籍测试用内存 localStorage；crypto.subtle 用可逆摘要替代，断言可核对口令。 */
function stubLocalEnv(): void {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  });
  vi.stubGlobal('crypto', {
    randomUUID: () => 'fixed-salt',
    subtle: {
      digest: async (_algorithm: string, bytes: Uint8Array) =>
        new TextEncoder().encode(`hashed:${new TextDecoder().decode(bytes)}`).buffer,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  stubLocalEnv();
  vi.mocked(api.logout).mockResolvedValue(null);
  vi.mocked(tryRefresh).mockResolvedValue(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('session busy state', () => {
  it('并发操作完成前保持 busy，最后一个结束后才解锁', async () => {
    let resolveFirst!: (value: { user: User; accessToken: string }) => void;
    let resolveSecond!: (value: { user: User; accessToken: string }) => void;
    vi.mocked(api.login)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const session = useSession();
    const first = session.login('a@b.c', 'password');
    const second = session.login('b@b.c', 'password');
    expect(session.busy).toBe(true);

    resolveFirst({ user, accessToken: 'first' });
    await flushPromises();
    expect(session.busy).toBe(true);

    resolveSecond({ user, accessToken: 'second' });
    await expect(second).resolves.toBe(true);
    await expect(first).resolves.toBe(true);
    expect(session.busy).toBe(false);
    expect(session.user).toEqual(user);
  });

  it('一个操作失败不会提前解除另一个操作的忙态', async () => {
    let rejectFirst!: (error: Error) => void;
    let resolveSecond!: (value: { user: User; accessToken: string }) => void;
    vi.mocked(api.login)
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const session = useSession();
    const first = session.login('a@b.c', 'password');
    const second = session.login('b@b.c', 'password');

    rejectFirst(new Error('first failed'));
    await expect(first).resolves.toBe(false);
    expect(session.busy).toBe(true);

    resolveSecond({ user, accessToken: 'second' });
    await expect(second).resolves.toBe(true);
    expect(session.busy).toBe(false);
    expect(session.error).toBe('');
  });
});

describe('离线道籍兜底（S36）', () => {
  const offline = (): ApiError => new ApiError(0, { code: 'OFFLINE', message: '离线' });

  it('API 不通时可本机立册，标记为仅本机道籍', async () => {
    vi.mocked(api.register).mockRejectedValue(offline());
    const session = useSession();

    await expect(session.register('a@b.c', 'password', '道友')).resolves.toBe(true);
    expect(session.user?.nickname).toBe('道友');
    expect(session.localOnly).toBe(true);
    expect(session.error).toBe('');
    expect(localStorage.getItem('wendao-local-session')).toBe('a@b.c');
    expect(localStorage.getItem('wendao-local-accounts')).toContain('fixed-salt');
  });

  it('刷新后无需令牌即可凭本机道籍归来', async () => {
    vi.mocked(api.register).mockRejectedValue(offline());
    const session = useSession();
    await session.register('a@b.c', 'password', '道友');

    // 刷新＝重建 Pinia 实例，localStorage 中的本机道籍仍在（不登出）。
    setActivePinia(createPinia());
    const restored = useSession();
    await restored.bootstrap();
    expect(restored.user?.nickname).toBe('道友');
    expect(restored.localOnly).toBe(true);
    expect(restored.ready).toBe(true);
    expect(tryRefresh).toHaveBeenCalled();
    expect(api.me).not.toHaveBeenCalled();
  });

  it('离线归来时口令错误不建立会话', async () => {
    vi.mocked(api.register).mockRejectedValue(offline());
    vi.mocked(api.login).mockRejectedValue(offline());
    const session = useSession();
    await session.register('a@b.c', 'password', '道友');
    await session.logout();

    await expect(session.login('a@b.c', 'wrong-pass')).resolves.toBe(false);
    expect(session.user).toBeNull();
    expect(session.error).toBe('口令不对。');
  });
});
