<script setup lang="ts">
/**
 * 据点页（水墨地标舆图 + 素笺实景详情卡 + 案头之事收口条）：
 * 左侧铺淡雅水墨州域底图与古印圆标，右侧以 16:9 素笺画框呈现选中地点实景与「此处可做」；
 * 「道途构筑」收进右上角轻量切换，不叠两排胶囊。
 */
import { ref } from 'vue';
import BaseNodeMap from '../../components/BaseNodeMap.vue';
import QuestDrawer from '../../components/QuestDrawer.vue';
import BuildPanel from '../../components/BuildPanel.vue';

const viewMode = ref<'map' | 'build'>('map');
</script>

<template>
  <section class="tab-page build-tab">
    <div class="build-mode-bar">
      <div class="build-mode-tabs" role="tablist" aria-label="据点视图切换">
        <button
          type="button"
          role="tab"
          class="build-mode-btn"
          :class="{ on: viewMode === 'map' }"
          :aria-selected="viewMode === 'map'"
          data-testid="build-mode-map"
          @click="viewMode = 'map'"
        >
          州域舆图
        </button>
        <button
          type="button"
          role="tab"
          class="build-mode-btn"
          :class="{ on: viewMode === 'build' }"
          :aria-selected="viewMode === 'build'"
          data-testid="build-mode-build"
          @click="viewMode = 'build'"
        >
          道途构筑
        </button>
      </div>
    </div>

    <div v-if="viewMode === 'map'" class="build-map-stack">
      <BaseNodeMap />
      <QuestDrawer />
    </div>
    <BuildPanel v-else />
  </section>
</template>

<style scoped>
.build-tab {
  display: grid;
  gap: 10px;
  align-content: start;
}
.build-mode-bar {
  display: flex;
  justify-content: flex-end;
}
.build-mode-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper2) 82%, transparent);
}
.build-mode-btn {
  border: 0;
  border-radius: 999px;
  padding: 4px 12px;
  background: transparent;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  transition:
    background 0.16s ease,
    color 0.16s ease;
}
.build-mode-btn.on {
  background: var(--jade-deep);
  color: var(--paper);
  font-weight: 600;
}
.build-map-stack {
  display: grid;
  gap: 0;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--paper);
  overflow: hidden;
  box-shadow: var(--shadow-1);
}
</style>
