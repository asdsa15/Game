import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { api, ApiError, type SaveDetail, type User } from '../api';
import { useSession } from './session';
import { CLOUD_SLOT, SAVE_KEY, useGame } from './game';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: { ...actual.api, getSave: vi.fn(), putSave: vi.fn(), trackEvent: vi.fn() },
  };
});

const getSave = vi.mocked(api.getSave);
const putSave = vi.mocked(api.putSave);
const flushPromises = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  useSession().user = null;
  getSave.mockRejectedValue(new ApiError(404, { code: 'SAVE_NOT_FOUND', message: '暂无存档' }));
  putSave.mockResolvedValue({
    slot: 0,
    version: 1,
    updatedAt: '2026-11-28T00:00:00.000Z',
    created: true,
  });
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('game store', () => {
  it('创角后依次记录 create、start 并进入 play', () => {
    const game = useGame();
    expect(
      game.create({
        name: '测试道友',
        age: 18,
        cultivation: 'xian',
        root: 'true_',
        rootEls: ['wood'],
        body: 'plain',
        gongfa: 'juqi',
      }),
    ).toBe(true);
    expect(game.state?.meta.phase).toBe('play');
    expect(game.commands.map((c) => c.name)).toEqual(['create', 'start']);
    expect(game.state?.domains.meta).toMatchObject({ name: '测试道友' });
    expect(game.state?.domains.economy).toMatchObject({ stones: 200 });
  });

  it('打坐积累修为并产生纪事，且自动存档', () => {
    const game = useGame();
    game.create({ name: '打坐', root: 'true_', rootEls: ['wood'], body: 'plain', gongfa: 'juqi' });
    const before = (game.state?.domains.cultivate as { xiuAcc: number }).xiuAcc;
    expect(game.dispatch('cultivate')).toBe(true);
    expect((game.state?.domains.cultivate as { xiuAcc: number }).xiuAcc).toBeGreaterThan(before);
    const logs = (game.state?.domains.meta as { log: { txt: string }[] }).log;
    expect(logs.some((log) => log.txt.includes('修为'))).toBe(true);
    expect(game.events.some((event) => event.type === 'log')).toBe(true);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
  });

  it('重开 store 后可恢复本地状态、命令与纪事', () => {
    const game = useGame();
    game.create({ name: '存档', age: 22, rootEls: ['water'] });
    game.dispatch('cultivate');
    const commands = JSON.stringify(game.commands);
    const logs = JSON.stringify((game.state?.domains.meta as { log: unknown }).log);
    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.hasGame).toBe(false);
    expect(restored.loadLocal()).toBe(true);
    expect(restored.state?.meta.phase).toBe('play');
    expect(JSON.stringify(restored.commands)).toBe(commands);
    expect(JSON.stringify((restored.state?.domains.meta as { log: unknown }).log)).toBe(logs);
  });

  it('批量修炼产生可消费的 result prompt', () => {
    const game = useGame();
    game.create({ name: '入定', rootEls: ['water'] });
    expect(game.dispatch('cultivate-to')).toBe(true);
    expect(game.prompt?.promptId).toBe('cultivate-to-result');
    game.closePrompt();
    expect(game.prompt).toBeNull();
  });

  it('主动斗法与战斗动作进入命令历史', () => {
    const game = useGame();
    game.create({ name: '试剑', rootEls: ['metal'] });
    expect(game.dispatch('start-combat')).toBe(true);
    expect(game.state?.meta.phase).toBe('combat');
    expect(game.dispatch('combat-action', { sub: 'attack' })).toBe(true);
    expect(game.dispatch('combat-wait')).toBe(true);
    expect(game.commands.slice(-3)).toEqual([
      { name: 'start-combat' },
      { name: 'combat-action', args: { sub: 'attack' } },
      { name: 'combat-wait' },
    ]);
  });

  it('战斗中服用丹药会消耗行囊并记录战斗命令', () => {
    const game = useGame();
    game.create({ name: '服药', rootEls: ['water'] });
    expect(game.dispatch('start-combat')).toBe(true);
    const before = (game.state?.domains.economy as { bag: Record<string, number> }).bag.pillHp;
    expect(game.dispatch('combat-action', { sub: 'pill', arg: 'pillHp' })).toBe(true);
    const after = (game.state?.domains.economy as { bag: Record<string, number> }).bag.pillHp;
    expect(after).toBe(before - 1);
    expect(game.commands.at(-1)).toEqual({
      name: 'combat-action',
      args: { sub: 'pill', arg: 'pillHp' },
    });
  });

  it('弹窗使用的装备与破境准备命令保留对象参数', () => {
    const game = useGame();
    game.create({ name: '备战', rootEls: ['metal'] });
    expect(game.dispatch('equip-skill', { id: 'zhiquan' })).toBe(true);
    expect(game.dispatch('prepare-break', { kind: 'place', value: 'cave' })).toBe(true);
    expect(game.commands.slice(-2)).toEqual([
      { name: 'equip-skill', args: { id: 'zhiquan' } },
      { name: 'prepare-break', args: { kind: 'place', value: 'cave' } },
    ]);
  });

  it('游客只写本地存档，不请求云端', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '游客', rootEls: ['wood'] });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(getSave).not.toHaveBeenCalled();
    expect(putSave).not.toHaveBeenCalled();
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
    expect(game.cloudStatus).toBe('idle');
  });

  it('登录后自动把当前本地存档上传到固定槽 0', async () => {
    const game = useGame();
    game.create({ name: '云游', rootEls: ['water'] });
    const user: User = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '2026-11-28T00:00:00.000Z',
    };
    useSession().user = user;
    await flushPromises();
    expect(getSave).toHaveBeenCalledWith(CLOUD_SLOT);
    expect(putSave).toHaveBeenCalledWith(
      CLOUD_SLOT,
      expect.objectContaining({
        format: 'wendao-save',
        version: 2,
        state: expect.objectContaining({
          meta: expect.objectContaining({ seed: game.state?.meta.seed }),
        }),
        meta: expect.objectContaining({ commands: game.commands }),
      }),
      undefined,
    );
    expect(game.cloudStatus).toBe('success');
    expect(game.cloudVersion).toBe(1);
    expect(game.lastSyncedAt).toBe('2026-11-28T00:00:00.000Z');
  });

  it('本地变更防抖同步，并带上已知云端版本', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '防抖', rootEls: ['wood'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    putSave.mockClear();
    expect(game.dispatch('cultivate')).toBe(true);
    await vi.advanceTimersByTimeAsync(799);
    expect(putSave).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(putSave).toHaveBeenCalledTimes(1);
    expect(putSave.mock.calls[0]?.[2]).toBe(1);
  });

  it('409 时保留本地进度并明确报告冲突，不自动重试覆盖', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '冲突', rootEls: ['metal'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    const before = JSON.stringify(game.state);
    putSave.mockClear();
    putSave.mockRejectedValue(
      new ApiError(409, {
        code: 'SAVE_CONFLICT',
        message: '版本冲突',
        details: { currentVersion: 2 },
      }),
    );
    game.dispatch('cultivate');
    expect(await game.syncNow()).toBe(false);
    expect(game.cloudStatus).toBe('conflict');
    expect(game.cloudVersion).toBe(2);
    expect(game.cloudError).toContain('本地进度已保留');
    expect(JSON.stringify(game.state)).not.toBe(before);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(putSave).toHaveBeenCalledTimes(1);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
  });

  it('冲突后只有明确覆盖才携带当前云端版本重试', async () => {
    const game = useGame();
    game.create({ name: '覆盖', rootEls: ['earth'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    putSave.mockRejectedValueOnce(
      new ApiError(409, {
        code: 'SAVE_CONFLICT',
        message: '版本冲突',
        details: { currentVersion: 3 },
      }),
    );
    game.dispatch('cultivate');
    await game.syncNow();
    expect(game.cloudStatus).toBe('conflict');
    expect(await game.syncNow()).toBe(false);
    expect(putSave).toHaveBeenCalledTimes(2);
    putSave.mockResolvedValueOnce({ slot: 0, version: 4, updatedAt: 'now', created: false });
    expect(await game.overwriteCloud()).toBe(true);
    expect(putSave.mock.calls.at(-1)?.[2]).toBe(3);
    expect(game.cloudVersion).toBe(4);
  });

  it('网络失败不破坏本地游戏，并可手动重试', async () => {
    const game = useGame();
    game.create({ name: '重试', rootEls: ['water'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    const before = game.state;
    putSave.mockRejectedValueOnce(new Error('offline'));
    game.dispatch('cultivate');
    expect(await game.syncNow()).toBe(false);
    expect(game.cloudStatus).toBe('error');
    expect(game.state).not.toBeNull();
    expect(before).not.toBeNull();
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
    putSave.mockResolvedValueOnce({ slot: 0, version: 2, updatedAt: 'now', created: false });
    expect(await game.syncNow()).toBe(true);
    expect(game.cloudStatus).toBe('success');
  });

  it('读取云端槽 0 会恢复状态和命令历史', async () => {
    const game = useGame();
    game.create({ name: '云端', rootEls: ['fire'] });
    game.dispatch('cultivate');
    const state = JSON.parse(JSON.stringify(game.state)) as NonNullable<typeof game.state>;
    const commands = JSON.parse(JSON.stringify(game.commands)) as typeof game.commands;
    game.reset();
    const detail: SaveDetail = {
      slot: 0,
      version: 7,
      contentVersion: state.meta.contentVersion,
      seed: state.meta.seed,
      updatedAt: '2026-11-28T01:00:00.000Z',
      meta: { commands },
      state: state as unknown as Record<string, unknown>,
    };
    getSave.mockResolvedValue(detail);
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    expect(game.hasGame).toBe(true);
    expect(game.commands).toEqual(commands);
    expect(game.cloudVersion).toBe(7);
    expect(game.cloudStatus).toBe('success');
  });
});
