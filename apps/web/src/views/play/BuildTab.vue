<script setup lang="ts">
/** 据点页（原 PlayView 内联页签）：L3 节点图在上，洞府构筑在下。 */
import TabScene from './TabScene.vue';
import BaseNodeMap from '../../components/BaseNodeMap.vue';
import QuestPanel from '../../components/QuestPanel.vue';
import BuildPanel from '../../components/BuildPanel.vue';
</script>

<template>
  <TabScene fallback-key="dongtian" alt="洞天福地" label="洞府" />
  <BaseNodeMap />
  <QuestPanel />
  <BuildPanel />
</template>
