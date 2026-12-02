/**
 * 页内导航契约（A 线）：面板只声明契约 §3.5 的 `target`，由 PlayView 统一执行切页。
 * 面板在独立挂载（单测、异步兜底）时拿到的 `go` 是 no-op，不抛错、不造路由。
 */
import { inject, provide, type InjectionKey } from 'vue';
import { parseTarget } from './copy';

export interface PlayNav {
  /** 按 `play/<mainTab>/<playTab>` 切页；返回是否真实定位成功。 */
  go(target: unknown): boolean;
}

const PLAY_NAV_KEY: InjectionKey<PlayNav> = Symbol('wendao.play-nav');

const NO_NAV: PlayNav = { go: () => false };

export function providePlayNav(nav: PlayNav): void {
  provide(PLAY_NAV_KEY, nav);
}

export function usePlayNav(): PlayNav {
  return inject(PLAY_NAV_KEY, NO_NAV);
}

/** 供 PlayView 复用：解析 target 并给出两段页签键。 */
export { parseTarget };
