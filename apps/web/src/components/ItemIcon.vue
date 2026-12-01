<script setup lang="ts">
import { computed } from 'vue';
import { iconFor } from '../icon-assets';

const props = withDefaults(
  defineProps<{
    id: string;
    table?: string;
    mark?: string;
    size?: number;
  }>(),
  { size: 44 },
);

const src = computed(() => iconFor(props.id, props.table));
const mark = computed(() => props.mark?.trim() || props.id.trim().slice(0, 1) || '物');
</script>

<template>
  <span class="item-icon" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true">
    <img v-if="src" :src="src" :alt="''" loading="lazy" decoding="async" />
    <span v-else class="item-icon__mark">{{ mark }}</span>
  </span>
</template>

<style scoped>
.item-icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--paper2);
}
.item-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  mix-blend-mode: multiply;
}
.item-icon__mark {
  font-family: var(--font-title);
  font-size: 17px;
  color: var(--muted);
}
:root[data-theme='dark'] .item-icon img {
  mix-blend-mode: normal;
  filter: brightness(0.92) saturate(0.95);
}
</style>
