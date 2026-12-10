/**
 * 斗法界面的模型注入点（Arch-1 · A3-1）。
 *
 * CombatView 建一次模型并 provide，四个子组件 inject 同一份：
 * 动画 watcher / 键盘监听 / vital cue 计时器只能有一份，否则一次掉血会播两次特效。
 */
import { inject, provide, type InjectionKey } from 'vue';
import type { CombatModel } from './useCombatModel';

const COMBAT_MODEL: InjectionKey<CombatModel> = Symbol('wendao-combat-model');

export function provideCombatModel(model: CombatModel): void {
  provide(COMBAT_MODEL, model);
}

export function useCombatContext(): CombatModel {
  const model = inject(COMBAT_MODEL);
  if (!model) throw new Error('斗法子组件必须在 CombatView 内使用（缺少 combat model）');
  return model;
}
