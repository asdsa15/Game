import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MAIN_TABS,
  PLAY_TABS,
  PLAY_TARGETS,
  isMainTab,
  isPlayTab,
  mainNavTestId,
  mainTabOf,
  playTargetOf,
  subNavTestId,
} from './play-tabs';
import { COPY_ENTRIES, isPlayTarget, parseTarget } from './copy';
import { PANEL_TAB_IDS } from './views/play/panel-pages';

/**
 * 契约 §3.5 的 22 条清单（第三份副本，故意留在测试里）。
 * 三份清单（play-tabs 真源 / 契约文档 / 本常量）一旦漂开，这条测试立刻红。
 */
const CONTRACT_TARGETS = [
  'play/trial/actions',
  'play/trial/levels',
  'play/trial/dungeon',
  'play/trial/ruin',
  'play/trial/timed',
  'play/base/build',
  'play/base/sect',
  'play/base/family',
  'play/base/relations',
  'play/base/cave',
  'play/base/chronicle',
  'play/aperture/companions',
  'play/aperture/spirits',
  'play/aperture/expansion',
  'play/aperture/shinto',
  'play/craft/craft',
  'play/craft/auction',
  'play/bag/bag',
  'play/bag/ledger',
  'play/person/foundation',
  'play/person/titles',
  'play/person/life',
  'play/person/meta',
];

describe('页签模型', () => {
  it('6 组 × 23 子页签，id 不重复', () => {
    expect(MAIN_TABS).toHaveLength(6);
    const ids = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((tab) => tab.id));
    expect(ids).toHaveLength(23);
    expect(new Set(ids).size).toBe(23);
  });

  it('每组至少一页、标签非空', () => {
    for (const main of MAIN_TABS) {
      expect(PLAY_TABS[main].length, main).toBeGreaterThan(0);
      for (const tab of PLAY_TABS[main]) expect(tab.label.trim(), tab.id).not.toBe('');
    }
  });

  it('target 由页签模型派生，23 条且不重复', () => {
    expect(PLAY_TARGETS).toHaveLength(23);
    expect(new Set(PLAY_TARGETS).size).toBe(23);
    for (const target of PLAY_TARGETS) expect(target).toMatch(/^play\/[a-z]+\/[a-z]+$/);
  });

  it('派生结果与契约 §3.5 的 23 条逐条一致', () => {
    expect([...PLAY_TARGETS].sort()).toEqual([...CONTRACT_TARGETS].sort());
  });

  it('target 的主组与页签归属一致', () => {
    for (const target of PLAY_TARGETS) {
      const [, main, tab] = target.split('/');
      expect(mainTabOf(tab!), target).toBe(main);
    }
  });
});

describe('页签落点映射', () => {
  it('15 个面板页 + 8 个 TabHost 特例恰好覆盖 23 子页', () => {
    const allIds = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((tab) => tab.id));
    const panelIds = PANEL_TAB_IDS as readonly string[];
    expect(panelIds).toHaveLength(15);
    expect(new Set(panelIds).size).toBe(15);
    for (const id of panelIds) expect(allIds, id).toContain(id);

    const special = allIds.filter((id) => !panelIds.includes(id)).sort();
    expect(special).toEqual(
      ['actions', 'bag', 'build', 'chronicle', 'craft', 'foundation', 'ledger', 'relations'].sort(),
    );

    // 特例分支必须真的落在 TabHost 模板上，面板集合统一走 isPanelTab。
    const host = readFileSync(new URL('./views/play/TabHost.vue', import.meta.url), 'utf8');
    expect(host).toContain('isPanelTab(tab)');
    for (const id of special) expect(host, id).toContain(`tab === '${id}'`);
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

describe('e2e testid 单源', () => {
  it('主导航与子页签的 testid 只由 id 派生，22 条互不重复', () => {
    expect(MAIN_TABS.map(mainNavTestId)).toEqual([
      'nav-main-base',
      'nav-main-trial',
      'nav-main-aperture',
      'nav-main-craft',
      'nav-main-bag',
      'nav-main-person',
    ]);
    const ids = MAIN_TABS.flatMap((main) => PLAY_TABS[main].map((tab) => tab.id));
    const testIds = ids.map(subNavTestId);
    expect(new Set(testIds).size).toBe(ids.length);
    for (const id of ids) expect(subNavTestId(id)).toBe(`nav-sub-${id}`);
  });

  /**
   * 删一个 testid 必红：组件必须真的把单源函数绑到 DOM 上。
   * 只断言函数输出格式不够——那只能证明函数对，不能证明页面用了它。
   */
  it('主导航与子页签组件确实绑定了 testid 单源函数', () => {
    const playView = readFileSync(new URL('./views/PlayView.vue', import.meta.url), 'utf8');
    expect(playView).toContain('data-testid="nav-sub"');
    expect(playView).toContain('subNavTestId(item.id)');

    const mainNav = readFileSync(new URL('./components/ui/MainNav.vue', import.meta.url), 'utf8');
    expect(mainNav).toContain('data-testid="nav-main"');
    expect(mainNav).toContain('mainNavTestId(item.id)');
  });

  it('e2e 支撑层不再维护中文导航映射表', () => {
    const support = readFileSync(new URL('../e2e/support.ts', import.meta.url), 'utf8');
    expect(support).not.toContain('NAV_MAIN');
    expect(support).not.toContain('NAV_SUB');
    expect(support).toContain('getByTestId');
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
