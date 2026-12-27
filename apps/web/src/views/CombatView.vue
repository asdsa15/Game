<script setup lang="ts">
/**
 * 斗法界面外壳（Arch-1 · A3-1）。
 *
 * 拆分后的职责边界：
 * - 模型：`useCombatModel()`（状态派生、动画 watcher、键盘监听、vital cue 计时器，只建一份）
 * - 战场：`CombatStage`（背景 / 立牌 / 距离 / 意图）
 * - 状态：`CombatStatusPanel`（敌我异状）
 * - 战报：`CombatLogDrawer`
 * - 指令：`CombatCommandRail`（行动分组 + 数字键徽标）
 * 本文件只剩「建立模型 + 三栏布局」，样式见 combat-view.css（根类命名空间，非 scoped）。
 */
import { useCombatModel } from './combat/useCombatModel';
import { provideCombatModel } from './combat/combat-context';
import CombatStage from './combat/CombatStage.vue';
import CombatStatusPanel from './combat/CombatStatusPanel.vue';
import CombatLogDrawer from './combat/CombatLogDrawer.vue';
import CombatCommandRail from './combat/CombatCommandRail.vue';
import CombatPolicyBar from './combat/CombatPolicyBar.vue';
import CombatReadout from './combat/CombatReadout.vue';

const model = useCombatModel();
provideCombatModel(model);
</script>

<template>
  <div class="combat-shell">
    <!-- 战况（1fr）：顶 3 行战报条、立牌、意图、距离与异状 -->
    <div class="combat-main">
      <CombatLogDrawer />
      <CombatPolicyBar />
      <CombatStage />
      <CombatReadout />
      <CombatStatusPanel />
    </div>

    <!-- 行动（300px）：桌面吸顶、移动端贴底常驻 -->
    <CombatCommandRail />
  </div>
</template>

<style src="./combat/combat-view.css"></style>
