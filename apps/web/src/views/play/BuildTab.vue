<script setup lang="ts">
/** 洞府页（原 PlayView 内联页签）。 */
import TabScene from './TabScene.vue';
import BuildPanel from '../../components/BuildPanel.vue';
</script>

<template>
  <TabScene fallback-key="dongtian" alt="洞天福地" label="洞府" />
  <BuildPanel />
</template>
