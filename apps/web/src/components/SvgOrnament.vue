<script setup lang="ts">
import { BATCH9_SVG, type Batch9SvgName } from '../batch9-art';

defineProps<{ name: Batch9SvgName }>();
const markup = BATCH9_SVG;
</script>

<template>
  <span class="svg-ornament" aria-hidden="true" v-html="markup[name]"></span>
</template>

<style scoped>
.svg-ornament {
  display: inline-flex;
  flex: none;
  width: 24px;
  height: 24px;
  color: var(--ink);
  vertical-align: middle;
}
.svg-ornament :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
