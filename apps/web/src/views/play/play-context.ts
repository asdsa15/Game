/**
 * 主循环界面的模型注入点（Arch-1 · A3-1）。
 *
 * PlayView 建一次模型并 provide；TabHost 与各页签壳 inject 同一份。
 * 单例是硬要求：`submitEnding` 的 watcher 与投胎预览的滚动复位都挂在这份模型上。
 */
import { inject, provide, type InjectionKey } from 'vue';
import type { PlayModel } from './usePlayModel';

const PLAY_MODEL: InjectionKey<PlayModel> = Symbol('wendao-play-model');

export function providePlayModel(model: PlayModel): void {
  provide(PLAY_MODEL, model);
}

export function usePlayContext(): PlayModel {
  const model = inject(PLAY_MODEL);
  if (!model) throw new Error('play 子组件必须在 PlayView 内使用（缺少 play model）');
  return model;
}
