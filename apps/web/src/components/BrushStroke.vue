<script setup lang="ts">
import { computed } from 'vue';
import { BATCH9_BRUSH, BATCH9_DIVIDER_LINE, type BrushTone } from '../batch9-art';

const props = withDefaults(
  defineProps<{
    tone?: BrushTone;
    line?: boolean;
  }>(),
  { tone: 'ink', line: false },
);
const src = computed(() => (props.line ? BATCH9_DIVIDER_LINE : BATCH9_BRUSH[props.tone]));
</script>

<template>
  <img class="brush-stroke" :class="{ 'is-line': line }" :src="src" alt="" aria-hidden="true" />
</template>

<style scoped>
.brush-stroke {
  display: block;
  width: 100%;
  height: 12px;
  object-fit: contain;
  object-position: left center;
  pointer-events: none;
}
.brush-stroke.is-line {
  height: 10px;
  opacity: 0.55;
}
</style>
