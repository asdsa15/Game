<script setup lang="ts">
/**
 * 斗法状态条（Arch-1 · A3-1）：紧凑单行展示敌我异状与势层数。
 */
import { useCombatContext } from './combat-context';

const { shiLayers, meStatus, foeStatus } = useCombatContext();
</script>

<template>
  <section class="rail-status" aria-label="战斗状态">
    <div class="status-group">
      <h3 class="is-me">我方</h3>
      <div class="chips">
        <span v-if="shiLayers" class="good">势 · {{ shiLayers }} 层</span>
        <span
          v-for="item in meStatus"
          :key="item.id"
          :class="item.tone"
          :title="item.debug ? `effect.type: ${item.debug}` : undefined"
          >{{ item.label }}</span
        >
        <span v-if="!shiLayers && !meStatus.length" class="is-empty">无异状</span>
      </div>
    </div>
    <div class="status-group">
      <h3 class="is-foe">敌方</h3>
      <div class="chips">
        <span
          v-for="item in foeStatus"
          :key="item.id"
          :class="item.tone"
          :title="item.debug ? `effect.type: ${item.debug}` : undefined"
          >{{ item.label }}</span
        >
        <span v-if="!foeStatus.length" class="is-empty">无异状</span>
      </div>
    </div>
  </section>
</template>
