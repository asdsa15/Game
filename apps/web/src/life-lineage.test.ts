import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame, type GameState } from '@wendao/core';
import {
  NEXT_LIFE_KEY,
  createGameWithStagedLife,
  stageNextLife,
  takeStagedLife,
} from './life-lineage';

const data = new Map<string, string>();

beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function newGame(lifeCount?: number | null): GameState {
  return createGame({
    seed: 'lineage-test',
    contentVersion: '0.3.0',
    now: 0,
    ...(lifeCount === undefined ? {} : { lifeCount }),
  });
}

function metaOf(state: GameState): Record<string, unknown> {
  return state.domains.meta as Record<string, unknown>;
}

describe('下一世本机桥接 life-lineage', () => {
  it('没有标记时是新局（第 1 世语义）', () => {
    expect(takeStagedLife()).toEqual({ staged: false });
  });

  it('next：上一世第 1 世 → 下一局 2；标记只消费一次', () => {
    stageNextLife(newGame(1), 'next');
    expect(data.get(NEXT_LIFE_KEY)).toBeTruthy();
    expect(takeStagedLife()).toEqual({ staged: true, lifeCount: 2 });
    expect(data.has(NEXT_LIFE_KEY)).toBe(false);
    expect(takeStagedLife()).toEqual({ staged: false });
  });

  it('same：重开此世保持世次；null 状态不写标记', () => {
    stageNextLife(newGame(3), 'same');
    expect(takeStagedLife()).toEqual({ staged: true, lifeCount: 3 });
    stageNextLife(null, 'next');
    expect(data.size).toBe(0);
    expect(takeStagedLife()).toEqual({ staged: false });
  });

  it('旧档缺 lifeCount：标记为未知；下一局不写字段（不猜）', () => {
    const old = newGame();
    delete metaOf(old).lifeCount;
    stageNextLife(old, 'next');
    expect(takeStagedLife()).toEqual({ staged: true, lifeCount: null });
    stageNextLife(newGame(null), 'next');
    expect(takeStagedLife()).toEqual({ staged: true, lifeCount: null });
  });

  it('损坏/非法标记按未知处理，不会伪造世次', () => {
    for (const raw of [
      'not-json',
      '{}',
      '{"lifeCount":0}',
      '{"lifeCount":-2}',
      '{"lifeCount":1.5}',
      '{"lifeCount":"2"}',
      'null',
    ]) {
      data.set(NEXT_LIFE_KEY, raw);
      expect(takeStagedLife()).toEqual({ staged: true, lifeCount: null });
    }
  });

  it('存储不可用时静默降级：不抛错，读不到标记视为新局', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => stageNextLife(newGame(1), 'next')).not.toThrow();
    expect(takeStagedLife()).toEqual({ staged: false });
  });

  it('createGameWithStagedLife 把暂存世次交给新状态，且只消费一次', () => {
    stageNextLife(newGame(4), 'next');
    const next = createGameWithStagedLife({ seed: 'lineage-test', contentVersion: '0.3.0' });
    expect(metaOf(next).lifeCount).toBe(5);
    const fresh = createGameWithStagedLife({ seed: 'lineage-test', contentVersion: '0.3.0' });
    expect(metaOf(fresh).lifeCount).toBe(1);
  });
});
