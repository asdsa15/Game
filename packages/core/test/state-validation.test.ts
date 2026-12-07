import { describe, expect, it } from 'vitest';
import { CONTENT } from '@wendao/content';
import {
  CoreError,
  apply,
  cmdCreate,
  cmdStart,
  createGame,
  isGameState,
  isLoadableState,
  migrateState,
  normalizeCultivateState,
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

  it('W1-4 新字段：旧档缺字段按默认补齐，新局写入松域默认值', () => {
    const normalize = normalizeCultivateState({ age: 18 });
    expect(normalize.breakRitual).toBeNull();
    expect(normalize.breakScars).toEqual([]);

    const created = apply(fresh(), cmdCreate, { name: '新档' }, { content: CONTENT }).state;
    expect(created.domains.shinto).toMatchObject({
      shenxing: 0,
      vowDebt: null,
      resentment: 0,
    });
    expect(created.domains.meta).toMatchObject({
      grants: null,
      creationOrigin: 'legacy',
      createRerolls: 0,
      legacyCreate: false,
    });
    expect(created.domains.cultivate).toMatchObject({ breakRitual: null, breakScars: [] });
    expect(() => parseGameState(created)).not.toThrow();
  });
});
