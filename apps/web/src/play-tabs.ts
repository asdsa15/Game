/**
 * 页签模型（表现层唯一真源，纯数据、无 Vue 依赖）。
 *
 * 三层 tab 压两层的落点：主导航 6 组 × 23 个子页签。
 * - `PLAY_TABS` 是唯一真源，PlayView 只消费、不再本地维护副本；
 * - `PLAY_TARGETS` 由它派生，`copy.ts` 的 target 白名单不再手写；
 * - `play-tabs.test.ts` 用契约 §3.5 的 23 条清单反向比对，文档漂了测试会红。
 *
 * 加页签只需改这一处：改完 PlayView 自动可见，文案 CTA 自动可用，测试自动校验。
 */
export type MainTab = 'base' | 'trial' | 'aperture' | 'craft' | 'bag' | 'person';

const TAB_DEFS = {
  base: [
    { id: 'build', label: '构筑' },
    { id: 'sect', label: '宗门' },
    { id: 'family', label: '家族' },
    { id: 'relations', label: '人事' },
    { id: 'cave', label: '福地' },
    { id: 'chronicle', label: '纪事' },
  ],
  trial: [
    { id: 'actions', label: '行事' },
    { id: 'levels', label: '关卡' },
    { id: 'dungeon', label: '秘境' },
    { id: 'ruin', label: '遗迹' },
    { id: 'timed', label: '时限' },
  ],
  aperture: [
    { id: 'companions', label: '伴生' },
    { id: 'spirits', label: '兽苑' },
    { id: 'expansion', label: '道藏' },
    { id: 'shinto', label: '神道' },
  ],
  craft: [
    { id: 'craft', label: '百工' },
    { id: 'auction', label: '拍卖' },
  ],
  bag: [
    { id: 'bag', label: '行囊' },
    { id: 'ledger', label: '账目' },
  ],
  person: [
    { id: 'foundation', label: '道基' },
    { id: 'titles', label: '道号' },
    { id: 'life', label: '人生' },
    { id: 'meta', label: '元系统' },
  ],
} as const;

export type PlayTab = (typeof TAB_DEFS)[MainTab][number]['id'];

export interface PlayTabItem {
  readonly id: PlayTab;
  readonly label: string;
}

/** 统一成同构数组，避免"联合类型上调用 .some/.map"的类型噪音。 */
export const PLAY_TABS: Record<MainTab, readonly PlayTabItem[]> = TAB_DEFS;

export const MAIN_TABS = Object.keys(TAB_DEFS) as MainTab[];

/** `play/<mainTab>/<playTab>` 的**精确**字面量联合（21 条，不含不存在的组合）。 */
export type PlayTarget = {
  [K in MainTab]: `play/${K}/${(typeof TAB_DEFS)[K][number]['id']}`;
}[MainTab];

export const PLAY_TARGETS: readonly PlayTarget[] = MAIN_TABS.flatMap((main) =>
  TAB_DEFS[main].map((tab) => `play/${main}/${tab.id}` as PlayTarget),
);

const TAB_TO_MAIN = new Map<string, MainTab>(
  MAIN_TABS.flatMap((main) => TAB_DEFS[main].map((tab) => [tab.id as string, main] as const)),
);

export function isMainTab(value: string): value is MainTab {
  return Object.prototype.hasOwnProperty.call(TAB_DEFS, value);
}

export function isPlayTab(value: string): value is PlayTab {
  return TAB_TO_MAIN.has(value);
}

/** 子页签属于哪一组；未知页签返回 null（调用方不得猜）。 */
export function mainTabOf(value: string): MainTab | null {
  return TAB_TO_MAIN.get(value) ?? null;
}

export function playTargetOf(main: MainTab, tab: PlayTab): PlayTarget | null {
  const target = `play/${main}/${tab}`;
  return (PLAY_TARGETS as readonly string[]).includes(target) ? (target as PlayTarget) : null;
}

/**
 * e2e 定位用的稳定 testid（维护提速方案 T4）。
 *
 * 只把「页签 id」写进 testid，不拼中文标签：文案改动不再拖动 e2e，
 * 而 id 属于本文件的单一真源。`play-tabs.test.ts` 会断言组件真的绑定了这两个函数。
 */
export function mainNavTestId(id: string): string {
  return `nav-main-${id}`;
}

export function subNavTestId(id: string): string {
  return `nav-sub-${id}`;
}
