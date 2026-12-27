import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { STATE_VERSION, lifeOrdinal, type GameState } from '@wendao/core';
import { stageNextLife } from '../life-lineage';
import { api, ApiError, type SaveDetail, type User } from '../api';
import { useSession } from './session';
import { CLOUD_SLOT, SAVE_KEY, useGame } from './game';
import { MAX_COMMAND_HISTORY, saveKeyFor } from './local-save';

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
        mode: 'legacy',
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
    game.create({
      name: '打坐',
      mode: 'legacy',
      root: 'true_',
      rootEls: ['wood'],
      body: 'plain',
      gongfa: 'juqi',
    });
    const before = (game.state?.domains.cultivate as { xiuAcc: number }).xiuAcc;
    expect(game.dispatch('cultivate')).toBe(true);
    expect((game.state?.domains.cultivate as { xiuAcc: number }).xiuAcc).toBeGreaterThan(before);
    const logs = (game.state?.domains.meta as { log: { txt: string }[] }).log;
    expect(logs.some((log) => log.txt.includes('修为'))).toBe(true);
    expect(game.events.some((event) => event.type === 'log')).toBe(true);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
  });

  it('旧版本本地档加载时先迁移到当前版本', () => {
    const game = useGame();
    game.create({ name: '旧本地档', mode: 'legacy', rootEls: ['water'] });
    const old = JSON.parse(JSON.stringify(game.state)) as GameState;
    old.meta.stateVersion = 3; // 降到 004 负责补域的版本：链会真实演练"补齐 daotrace/codex/spirits/cave"
    delete old.domains.daotrace;
    delete old.domains.codex;
    delete old.domains.spirits;
    delete old.domains.cave;
    globalThis.localStorage.setItem(
      SAVE_KEY,
      JSON.stringify({
        format: 'wendao-play',
        version: 1,
        state: old,
        commands: game.commands,
      }),
    );

    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.loadLocal()).toBe(true);
    expect(restored.state?.meta.stateVersion).toBe(STATE_VERSION);
    expect(restored.state?.domains.daotrace).toBeDefined();
    expect(restored.state?.domains.codex).toBeDefined();
  });

  it('旧版本云端档恢复时先迁移到当前版本', async () => {
    const game = useGame();
    game.create({ name: '旧云档', rootEls: ['wood'] });
    const old = JSON.parse(JSON.stringify(game.state)) as GameState;
    old.meta.stateVersion = 3; // 降到 004 负责补域的版本：链会真实演练"补齐 daotrace/codex/spirits/cave"
    delete old.domains.daotrace;
    delete old.domains.codex;
    delete old.domains.spirits;
    delete old.domains.cave;
    const commands = JSON.parse(JSON.stringify(game.commands)) as typeof game.commands;
    game.reset();

    getSave.mockResolvedValue({
      slot: CLOUD_SLOT,
      version: 3,
      contentVersion: old.meta.contentVersion,
      seed: old.meta.seed,
      updatedAt: '2026-12-04T00:00:00.000Z',
      meta: { commands },
      state: old as unknown as Record<string, unknown>,
    });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();

    expect(game.state?.meta.stateVersion).toBe(STATE_VERSION);
    expect(game.state?.domains.daotrace).toBeDefined();
    expect(game.cloudStatus).toBe('success');
  });

  it('命令史达到上限后仍可继续本地游玩与存档，但标记命令史已截断', () => {
    const game = useGame();
    game.create({
      name: '命令上限',
      mode: 'legacy',
      root: 'true_',
      rootEls: ['earth'],
      body: 'plain',
      gongfa: 'juqi',
    });
    for (let i = game.commands.length; i < MAX_COMMAND_HISTORY; i += 1) {
      game.commands.push({ name: 'log' });
    }
    const beforeTurn = game.state?.meta.turn ?? 0;

    expect(game.dispatch('cultivate')).toBe(true);
    expect(game.state?.meta.turn).toBeGreaterThan(beforeTurn);
    expect(game.commands.length).toBe(MAX_COMMAND_HISTORY);
    expect(game.historyComplete).toBe(false);

    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.loadLocal()).toBe(true);
    expect(restored.historyComplete).toBe(false);
    expect(restored.dispatch('cultivate')).toBe(true);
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

  it('破境失败结果在刷新恢复后仍可继续', () => {
    const game = useGame();
    game.create({ name: '破境', rootEls: ['water'] });
    const cultivate = game.state?.domains.cultivate as Record<string, unknown>;
    Object.assign(cultivate, {
      xRealm: 1,
      xStage: 3,
      xiuwei: 150,
      holdEvent: false,
    });
    Object.assign(game.state?.domains.meta as Record<string, unknown>, {
      hp: 1,
      hpMax: 100,
      stats: { qualify: 0, insight: 0, sense: 0, speed: 0, heart: 0, fate: 0 },
    });
    Object.assign(game.state?.domains.shinto as Record<string, unknown>, { karma: 0 });
    if (game.state) game.state.meta.rngState = 2;
    expect(game.dispatch('break-xian'), game.error).toBe(true);
    expect(game.prompt).toMatchObject({
      promptId: 'break-result',
      payload: { fail: true },
    });

    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.loadLocal()).toBe(true);
    expect(restored.prompt).toMatchObject({
      promptId: 'break-result',
      payload: { fail: true },
    });
    expect(restored.dispatch('continue-after-break')).toBe(true);
    expect(restored.prompt).toBeNull();
    expect((restored.state?.domains.cultivate as Record<string, unknown>).holdEvent).toBe(false);
    expect(restored.commands.at(-1)).toEqual({ name: 'continue-after-break' });
  });

  it('旧版失败存档没有结果数据时自动解除孤立事件锁', () => {
    const game = useGame();
    game.create({ name: '旧存档', rootEls: ['water'] });
    Object.assign(game.state?.domains.cultivate as Record<string, unknown>, {
      holdEvent: true,
      breakPop: null,
      afterBreak: [],
    });
    expect(game.saveLocal()).toBe(true);

    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.loadLocal()).toBe(true);
    expect(restored.prompt).toBeNull();
    expect((restored.state?.domains.cultivate as Record<string, unknown>).holdEvent).toBe(false);
    expect(restored.commands.at(-1)).toEqual({ name: 'continue-after-break' });
    const saved = JSON.parse(globalThis.localStorage.getItem(SAVE_KEY)!) as {
      commands: { name: string }[];
    };
    expect(saved.commands.at(-1)).toEqual({ name: 'continue-after-break' });
  });

  it('旧版破境后续存档恢复队首手续而不重复掷随机数', () => {
    const game = useGame();
    game.create({ name: '后续存档', rootEls: ['water'] });
    Object.assign(game.state?.domains.cultivate as Record<string, unknown>, {
      holdEvent: true,
      breakPop: null,
      afterBreak: ['fate', 'daoyin'],
    });
    expect(game.saveLocal()).toBe(true);

    setActivePinia(createPinia());
    const restored = useGame();
    expect(restored.loadLocal()).toBe(true);
    expect(restored.prompt).toMatchObject({
      promptId: 'after-break:fate',
      payload: { step: 'fate' },
    });
    expect((restored.state?.domains.cultivate as Record<string, unknown>).afterBreak).toEqual([
      'fate',
      'daoyin',
    ]);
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

  it('本地存储缺失或写入失败时报告不可用，不伪报保存成功', () => {
    const storages: (Storage | undefined)[] = [
      undefined,
      {
        setItem: () => {
          throw new Error('storage disabled');
        },
      } as unknown as Storage,
    ];
    for (const unavailable of storages) {
      setActivePinia(createPinia());
      vi.stubGlobal('localStorage', unavailable);
      const game = useGame();
      expect(game.saving).toBe('unsaved');
      expect(game.create({ name: '无存储', rootEls: ['water'] })).toBe(true);
      expect(game.state?.domains.meta).toMatchObject({ name: '无存储' });
      expect(game.saving).toBe('error');
      expect(game.error).toBe('本机纸卷未落墨。重试一次？');
    }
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

  it('登出或切换账号会清空内存并隔离槽位，但保留原账号本地存档', async () => {
    const userA: User = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '甲',
      role: 'player',
      createdAt: '',
    };
    const game = useGame();
    useSession().user = userA;
    await flushPromises();
    game.create({ name: '账号A', rootEls: ['water'] });
    await flushPromises();
    expect(globalThis.localStorage.getItem(saveKeyFor('u1'))).toBeTruthy();

    useSession().user = null;
    await flushPromises();
    expect(game.hasGame).toBe(false);
    expect(globalThis.localStorage.getItem(saveKeyFor('u1'))).toBeTruthy();
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeNull();

    putSave.mockClear();
    getSave.mockClear();
    useSession().user = { ...userA, id: 'u2', email: 'b@b.c', nickname: '乙' };
    await flushPromises();
    expect(game.hasGame).toBe(false);
    expect(putSave).not.toHaveBeenCalled();

    useSession().user = userA;
    await flushPromises();
    expect(game.loadLocal()).toBe(true);
    expect(game.state?.domains.meta).toMatchObject({ name: '账号A' });
  });

  it('损坏存档不被创角预览覆盖，且可从滚动备份恢复', () => {
    const game = useGame();
    game.create({ name: '待恢复道友', rootEls: ['wood'] });
    game.dispatch('cultivate');
    globalThis.localStorage.setItem(SAVE_KEY, '{broken-json');

    setActivePinia(createPinia());
    const next = useGame();
    expect(next.loadLocal()).toBe(false);
    expect(next.corruptedSaveRaw).toBe('{broken-json');
    expect(next.hasBackupSave).toBe(true);

    expect(next.previewCreation(false)).toBe(true);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBe('{broken-json');

    expect(next.restoreBackup()).toBe(true);
    expect(next.state?.domains.meta).toMatchObject({ name: '待恢复道友' });
    expect(next.corruptedSaveRaw).toBeNull();
  });

  it('导入文本码时若本地落盘失败，返回 false 并标记 saving error', async () => {
    const game = useGame();
    game.create({ name: '导出源', rootEls: ['fire'] });
    const code = await game.exportSaveCode();
    game.reset();

    const rawStorage = globalThis.localStorage;
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => rawStorage.getItem(k),
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (k: string) => rawStorage.removeItem(k),
      clear: () => rawStorage.clear(),
    });

    expect(await game.importSaveCode(code!)).toBe(false);
    expect(game.saving).toBe('error');
    expect(game.notice).toContain('本机保存失败');
  });

  it('双标签页并发修改时拒绝静默覆盖较新的本地存档', () => {
    const tabA = useGame();
    tabA.create({ name: '双开甲', rootEls: ['water'] });
    const savedBefore = globalThis.localStorage.getItem(SAVE_KEY)!;
    const bumped = JSON.parse(savedBefore) as { rev: number };
    bumped.rev += 3;
    globalThis.localStorage.setItem(SAVE_KEY, JSON.stringify(bumped));

    expect(tabA.dispatch('cultivate')).toBe(true);
    expect(tabA.saving).toBe('error');
    expect(tabA.error).toContain('另一窗口');
    expect((JSON.parse(globalThis.localStorage.getItem(SAVE_KEY)!) as { rev: number }).rev).toBe(
      bumped.rev,
    );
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
    expect(getSave).toHaveBeenCalledWith(CLOUD_SLOT, expect.anything());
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
      expect.anything(),
    );
    expect(game.cloudStatus).toBe('success');
    expect(game.cloudVersion).toBe(1);
    expect(game.lastSyncedAt).toBe('2026-11-28T00:00:00.000Z');
  });

  it('未知云端版本时先读版本再条件写入，不盲目覆盖', async () => {
    const game = useGame();
    game.create({ name: '条件写入', rootEls: ['wood'] });
    const detail: SaveDetail = {
      slot: 0,
      version: 7,
      contentVersion: game.state!.meta.contentVersion,
      seed: game.state!.meta.seed,
      updatedAt: '2026-11-28T02:00:00.000Z',
      meta: { commands: game.commands },
      state: game.state as unknown as Record<string, unknown>,
    };
    getSave.mockRejectedValueOnce(new ApiError(404, { code: 'SAVE_NOT_FOUND', message: '无档' }));
    getSave.mockResolvedValueOnce(detail);
    putSave.mockResolvedValueOnce({ slot: 0, version: 8, updatedAt: 'now', created: false });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    expect(getSave).toHaveBeenCalledTimes(2);
    expect(putSave).toHaveBeenCalledWith(CLOUD_SLOT, expect.anything(), 7, expect.anything());
    expect(game.cloudVersion).toBe(8);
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

  it('首次读取云端版本的非 404 失败会显示错误且不产生未处理拒绝', async () => {
    const game = useGame();
    game.create({ name: '读版本失败', rootEls: ['water'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    game.reset();
    game.create({ name: '读版本重试', rootEls: ['water'] });
    putSave.mockClear();
    getSave.mockRejectedValue(new Error('读取云端版本失败'));

    await expect(game.syncNow()).resolves.toBe(false);
    expect(putSave).not.toHaveBeenCalled();
    expect(game.cloudStatus).toBe('error');
    expect(game.cloudError).toBe('合卷未成，本机进度已保留。');
    expect(game.state?.domains.meta).toMatchObject({ name: '读版本重试' });
  });

  it('云写 429 属瞬时故障：2 秒后自动补试，成功后解除错误态', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '补试道人', rootEls: ['wood'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    putSave.mockRejectedValueOnce(new ApiError(429, { code: 'RATE_LIMIT', message: '落墨未干' }));
    putSave.mockClear();
    expect(game.dispatch('cultivate')).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(game.cloudStatus).toBe('error');
    expect(game.cloudError).toBe('合卷未成，本机进度已保留。');
    putSave.mockClear();
    await vi.advanceTimersByTimeAsync(1999);
    expect(putSave).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(putSave).toHaveBeenCalledTimes(1);
    await flushPromises();
    expect(game.cloudStatus).toBe('success');
    expect(game.cloudError).toBe('');
  });

  it('5xx 连续失败自动补试至多两次，不再骚扰服务端', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '断链道人', rootEls: ['wood'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    putSave.mockRejectedValue(new ApiError(503, { code: 'DB_DOWN', message: '云路暂断' }));
    putSave.mockClear();
    expect(game.dispatch('cultivate')).toBe(true);
    await vi.advanceTimersByTimeAsync(800);
    expect(putSave).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(putSave).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(putSave).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(putSave).toHaveBeenCalledTimes(3);
    expect(game.cloudStatus).toBe('error');
  });

  it('重开中断旧云读取后，新一局仍可同步且不被旧响应锁住', async () => {
    vi.useFakeTimers();
    const game = useGame();
    game.create({ name: '旧一局', rootEls: ['water'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    const previous = game.state!;
    let resolveOld!: (detail: SaveDetail) => void;
    getSave.mockImplementationOnce(
      () =>
        new Promise<SaveDetail>((resolve) => {
          resolveOld = resolve;
        }),
    );
    const oldLoad = game.loadCloud();

    game.reset();
    game.create({ name: '新一局', rootEls: ['wood'] });
    await expect(game.syncNow()).resolves.toBe(true);
    resolveOld({
      slot: 0,
      version: 9,
      contentVersion: previous.meta.contentVersion,
      seed: previous.meta.seed,
      updatedAt: 'old',
      meta: {},
      state: previous as unknown as Record<string, unknown>,
    });
    await expect(oldLoad).resolves.toBe(false);
    expect(game.state?.domains.meta).toMatchObject({ name: '新一局' });
    expect(game.cloudStatus).toBe('success');

    game.dispatch('cultivate');
    await expect(game.syncNow()).resolves.toBe(true);
    expect(game.cloudStatus).toBe('success');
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
    expect(game.cloudError).toBe('云端与本机各执一词。择一而续。');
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

  it('读取云端期间产生的新本地操作不会被旧响应覆盖', async () => {
    const game = useGame();
    game.create({ name: '慢读档', rootEls: ['fire'] });
    useSession().user = {
      id: 'u1',
      email: 'a@b.c',
      nickname: '道友',
      role: 'player',
      createdAt: '',
    };
    await flushPromises();
    const previous = game.state!;
    let resolveGet!: (detail: SaveDetail) => void;
    getSave.mockImplementationOnce(
      () =>
        new Promise<SaveDetail>((resolve) => {
          resolveGet = resolve;
        }),
    );
    const loading = game.loadCloud();
    expect(game.dispatch('cultivate')).toBe(true);
    const current = JSON.stringify(game.state);
    resolveGet({
      slot: 0,
      version: 9,
      contentVersion: previous.meta.contentVersion,
      seed: previous.meta.seed,
      updatedAt: '2026-11-28T03:00:00.000Z',
      meta: { commands: [] },
      state: previous as unknown as Record<string, unknown>,
    });
    expect(await loading).toBe(false);
    expect(JSON.stringify(game.state)).toBe(current);
    expect(game.cloudStatus).toBe('conflict');
    expect(game.cloudError).toBe('云端与本机各执一词。择一而续。');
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

  it('签名文本码可恢复状态、命令历史与本地存档', async () => {
    const game = useGame();
    game.create({ name: '文本码备份', rootEls: ['water'] });
    game.dispatch('cultivate');
    const commands = JSON.parse(JSON.stringify(game.commands)) as typeof game.commands;
    const name = (game.state?.domains.meta as { name: string }).name;
    const code = await game.exportSaveCode();
    expect(code).toMatch(/^WDS2\.[A-Za-z0-9+/]+={0,2}\.[0-9a-f]{64}$/);
    game.reset();
    expect(await game.importSaveCode(code!)).toBe(true);
    expect((game.state?.domains.meta as { name: string }).name).toBe(name);
    expect(game.commands).toEqual(commands);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();
    expect(game.notice).toContain('存档文本码');
  });

  it('被篡改的文本码被拒绝且不覆盖当前进度', async () => {
    const game = useGame();
    game.create({ name: '保留进度', rootEls: ['water'] });
    const before = JSON.stringify(game.state);
    const code = await game.exportSaveCode();
    const tampered = `${code![0] === 'A' ? 'B' : 'A'}${code!.slice(1)}`;
    await expect(game.importSaveCode(tampered)).rejects.toThrow(/签名无效|格式无效/);
    expect(JSON.stringify(game.state)).toBe(before);
    expect(game.notice).toBe('');
  });

  it('无进度时导出文本码返回 null', async () => {
    expect(await useGame().exportSaveCode()).toBeNull();
  });
});

describe('世次桥接：只有真正进入下一世才递增', () => {
  const createPlain = (game: ReturnType<typeof useGame>, name = '世次'): void => {
    expect(game.create({ name, rootEls: ['wood'] })).toBe(true);
  };

  it('新开一局默认第 1 世；普通 reset 后再新开仍是第 1 世，不会被时间/重置污染', () => {
    const game = useGame();
    createPlain(game);
    expect(lifeOrdinal(game.state!)).toBe(1);
    const before = JSON.stringify(game.state);
    // 只读检查：不存在把 turn 当世次的旧文案依赖
    expect((game.state!.domains.meta as Record<string, unknown>).lifeCount).toBe(1);
    expect(JSON.stringify(game.state)).toBe(before);
    game.reset();
    expect(game.state).toBeNull();
    createPlain(game, '再开');
    expect(lifeOrdinal(game.state!)).toBe(1);
  });

  it('结局卡「再入轮回」→ 标记下一世；新局为第 2 世，标记只消费一次', () => {
    const game = useGame();
    createPlain(game);
    stageNextLife(game.state, 'next');
    game.reset();
    // 进入创角时 prepareCreate(false) 就会消费标记并建好第 2 世的新状态
    expect(game.previewCreation()).toBe(true);
    expect(lifeOrdinal(game.state!)).toBe(2);
    expect(game.state!.meta.phase).toBe('create');
    // 真正完成创角落盘后仍是第 2 世
    createPlain(game, '第二世');
    expect(lifeOrdinal(game.state!)).toBe(2);
    expect(game.state!.meta.phase).toBe('play');
    // 标记已删，之后普通 reset + 新开回到第 1 世
    game.reset();
    createPlain(game, '普通新开');
    expect(lifeOrdinal(game.state!)).toBe(1);
  });

  it('存档页「重开此世」保持当前世次（不递增也不归零）', () => {
    const game = useGame();
    createPlain(game, '第三世');
    const state = JSON.parse(JSON.stringify(game.state)) as GameState;
    (state.domains.meta as Record<string, unknown>).lifeCount = 3;
    stageNextLife(state, 'same');
    game.reset();
    expect(game.previewCreation()).toBe(true);
    expect(lifeOrdinal(game.state!)).toBe(3);
  });

  it('旧档缺 lifeCount：再入轮回后新局仍不写世次（不猜、不补 1）', () => {
    const game = useGame();
    createPlain(game, '旧档');
    delete (game.state!.domains.meta as Record<string, unknown>).lifeCount;
    expect(lifeOrdinal(game.state!)).toBeNull();
    stageNextLife(game.state, 'next');
    game.reset();
    expect(game.previewCreation()).toBe(true);
    expect(lifeOrdinal(game.state!)).toBeNull();
    expect('lifeCount' in (game.state!.domains.meta as Record<string, unknown>)).toBe(false);
    createPlain(game, '旧档来世');
    expect(lifeOrdinal(game.state!)).toBeNull();
  });
});
