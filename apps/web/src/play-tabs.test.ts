import { describe, expect, it } from 'vitest';
import {
  MAIN_TABS,
  PLAY_TABS,
  PLAY_TARGETS,
  isMainTab,
  isPlayTab,
  mainTabOf,
  playTargetOf,
} from './play-tabs';
import { COPY_ENTRIES, isPlayTarget, parseTarget } from './copy';

/**
 * 契约 §3.5 的 21 条清单（第三份副本，故意留在测试里）。
 * 三份清单（play-tabs 真源 / 契约文档 / 本常量）一旦漂开，这条测试立刻红。
 */
const CONTRACT_TARGETS = [
  'play/trial/actions',
  'play/trial/dungeon',
  'play/trial/ruin',
  'play/trial/auction',
  'play/trial/timed',
  'play/base/build',
  'play/base/relations',
  'play/base/chronicle',
  'play/base/ledger',
  'play/base/cave',
  'play/base/life',
  'play/base/meta',
  'play/aperture/companions',
  'play/aperture/expansion',
  'play/aperture/shinto',
  'play/nest/spirits',
  'play/craft/craft',
  'play/bag/bag',
  'play/person/foundation',
  'play/person/titles',
  'play/person/family',
];

describe('页签模型', () => {
  it('7 组 × 21 子页签，id 不重复', () => {
    expect(MAIN_TABS).toHaveLength(7);
    const ids = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((tab) => tab.id));
    expect(ids).toHaveLength(21);
    expect(new Set(ids).size).toBe(21);
  });

  it('每组至少一页、标签非空', () => {
    for (const main of MAIN_TABS) {
      expect(PLAY_TABS[main].length, main).toBeGreaterThan(0);
      for (const tab of PLAY_TABS[main]) expect(tab.label.trim(), tab.id).not.toBe('');
    }
  });

  it('target 由页签模型派生，21 条且不重复', () => {
    expect(PLAY_TARGETS).toHaveLength(21);
    expect(new Set(PLAY_TARGETS).size).toBe(21);
    for (const target of PLAY_TARGETS) expect(target).toMatch(/^play\/[a-z]+\/[a-z]+$/);
  });

  it('派生结果与契约 §3.5 的 21 条逐条一致', () => {
    expect([...PLAY_TARGETS].sort()).toEqual([...CONTRACT_TARGETS].sort());
  });

  it('target 的主组与页签归属一致', () => {
    for (const target of PLAY_TARGETS) {
      const [, main, tab] = target.split('/');
      expect(mainTabOf(tab!), target).toBe(main);
    }
  });
});

describe('页签判定', () => {
  it('已知页签与未知页签', () => {
    expect(isPlayTab('actions')).toBe(true);
    expect(isPlayTab('spiritCombos')).toBe(false); // 面板内页签，不是路由页签
    expect(isMainTab('trial')).toBe(true);
    expect(isMainTab('nope')).toBe(false);
    expect(mainTabOf('nope')).toBeNull();
  });

  it('不存在的组合不得拼出 target', () => {
    expect(playTargetOf('base', 'actions')).toBeNull();
    expect(playTargetOf('trial', 'actions')).toBe('play/trial/actions');
  });

  it('parseTarget 拒绝 main 与 tab 不匹配的键', () => {
    expect(parseTarget('play/trial/actions')).toEqual({ main: 'trial', tab: 'actions' });
    expect(parseTarget('play/base/actions')).toBeNull();
    expect(parseTarget('play/trial/daotrace')).toBeNull();
  });
});

describe('文案 CTA 可达性', () => {
  it('每条 empty.* 的 target 都能落到真实页签', () => {
    for (const [key, entry] of Object.entries(COPY_ENTRIES)) {
      if (!key.startsWith('empty.')) continue;
      if (entry.target) expect(isPlayTarget(entry.target), `${key} → ${entry.target}`).toBe(true);
      for (const variant of Object.values(entry.variants ?? {})) {
        if (variant.target) expect(isPlayTarget(variant.target), `${key} 变体`).toBe(true);
      }
    }
  });

  it('空态 target 指向的页签都在 PLAY_TABS 里（不会点了没反应）', () => {
    const reachable = new Set<string>(PLAY_TARGETS);
    for (const [key, entry] of Object.entries(COPY_ENTRIES)) {
      if (!key.startsWith('empty.') || !entry.target) continue;
      expect(reachable.has(entry.target), key).toBe(true);
    }
  });
});
