import { describe, expect, it } from 'vitest';
import {
  CoreError,
  apply,
  cmdStart,
  createGame,
  isGameState,
  isLoadableState,
  migrateState,
  parseGameState,
  type GameState,
} from '../src/index.ts';

const NOW = 1_700_000_000_000;

function fresh(): GameState {
  return createGame({ seed: 'state-validation', contentVersion: 'test', now: NOW });
}

describe('域级状态校验', () => {
  it('外壳合法但域内容损坏时，isGameState 仍为 true，isLoadableState 为 false', () => {
    const bad = fresh();
    bad.domains.cultivate = {};

    expect(isGameState(bad)).toBe(true);
    expect(isLoadableState(bad)).toBe(false);
  });

  it('parseGameState 对坏域抛 SAVE_STATE_INVALID，而不是放行到规则层', () => {
    const bad = fresh();
    bad.domains.cultivate = {};

    try {
      parseGameState(bad);
      throw new Error('本该抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(CoreError);
      expect((error as CoreError).code).toBe('SAVE_STATE_INVALID');
      expect((error as CoreError).message).toContain('domains.cultivate');
    }
  });

  it('apply 出口会拒绝命令产生的坏域', () => {
    const bad = fresh();
    bad.domains.cultivate = {};

    expect(() => apply(bad, cmdStart)).toThrow(CoreError);
  });

  it('当前版本状态也必须通过严格校验，不能被 migrateState 的短路放过', () => {
    const bad = fresh();
    bad.domains.cultivate = {};

    expect(() =>
      migrateState(bad, {
        contentVersion: bad.meta.contentVersion,
        savedAt: bad.meta.createdAt,
        from: 'test',
      }),
    ).toThrow(CoreError);
  });

  it('createGame 的外壳与空域可以通过严格校验', () => {
    expect(() => parseGameState(fresh())).not.toThrow();
    expect(isLoadableState(fresh())).toBe(true);
  });
});
