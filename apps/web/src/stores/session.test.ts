import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { api, type User } from '../api';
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

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  vi.mocked(api.logout).mockResolvedValue(null);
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
