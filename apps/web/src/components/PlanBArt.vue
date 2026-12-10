<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { resolvePlanBArt } from '../plan-b-art';

const props = withDefaults(
  defineProps<{
    artKey: string | null;
    label: string;
    shape?: 'square' | 'portrait' | 'banner';
    size?: 'sm' | 'md';
    eager?: boolean;
  }>(),
  { artKey: null, shape: 'square', size: 'md', eager: false },
);
const src = ref<string | null>(null);
const fallback = computed(() => props.label.split('·').at(-1)?.trim().slice(0, 1) || '图');
let requestId = 0;

watch(
  () => props.artKey,
  async (key) => {
    const current = ++requestId;
    src.value = null;
    const resolved = key ? await resolvePlanBArt(key) : null;
    if (current === requestId) src.value = resolved;
  },
  { immediate: true },
);
</script>

<template>
  <span
    class="plan-b-art"
    :class="[`is-${shape}`, `art-${size}`, { 'is-empty': !src }]"
    aria-hidden="true"
  >
    <img
      v-if="src"
      :src="src"
      :alt="label"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      :fetchpriority="eager ? 'high' : undefined"
      @error="src = null"
    />
    <span v-else class="plan-b-art__fallback">{{ fallback }}</span>
  </span>
</template>

<style scoped>
.plan-b-art {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: #f4eddd;
  color: var(--gold-dim);
  vertical-align: middle;
}
.plan-b-art.is-square {
  width: 56px;
  height: 56px;
}
.plan-b-art.is-portrait {
  width: 72px;
  height: 108px;
}
.plan-b-art.art-sm {
  width: 34px;
  height: 34px;
}
.plan-b-art.is-banner {
  width: 100%;
  height: auto;
  aspect-ratio: 16 / 9;
}
.plan-b-art img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.plan-b-art__fallback {
  font-family: var(--font-title);
  font-size: 22px;
}
</style>
