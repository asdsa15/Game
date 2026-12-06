<script setup lang="ts">
/** 据点页（原 PlayView 内联页签）：L3 节点图在上，洞府构筑在下。 */
import TabScene from './TabScene.vue';
import BaseNodeMap from '../../components/BaseNodeMap.vue';
import QuestPanel from '../../components/QuestPanel.vue';
import BuildPanel from '../../components/BuildPanel.vue';
</script>

<template>
  <!-- 20261206：多根页签必须套 .tab-page 滚动容器，否则内容落在 overflow:hidden
       的 .center-col 里，首屏以下永久裁切（坊市卡看不到的根因）。 -->
  <section class="tab-page build-tab">
    <TabScene fallback-key="dongtian" alt="洞天福地" label="洞府" />
    <BaseNodeMap />
    <QuestPanel />
    <BuildPanel />
  </section>
</template>
