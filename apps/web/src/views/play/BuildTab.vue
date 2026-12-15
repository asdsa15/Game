<script setup lang="ts">
/** 据点页：全景州境节点图在上，紧凑委托条与单屏分卷构筑板在下。 */
import BaseNodeMap from '../../components/BaseNodeMap.vue';
import QuestPanel from '../../components/QuestPanel.vue';
import BuildPanel from '../../components/BuildPanel.vue';
</script>

<template>
  <section class="tab-page build-tab">
    <BaseNodeMap />
    <QuestPanel />
    <BuildPanel />
  </section>
</template>

<style scoped>
.build-tab {
  display: grid;
  gap: 10px;
  align-content: start;
}
</style>
