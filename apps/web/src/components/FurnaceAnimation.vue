<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { BATCH9_FURNACE } from '../batch9-art';

withDefaults(defineProps<{ open?: boolean }>(), { open: false });
const frameStyle = Object.fromEntries(
  [...BATCH9_FURNACE.closed, ...BATCH9_FURNACE.open].map((url, index) => [
    `--furnace-${index}`,
    `url("${url}")`,
  ]),
) as CSSProperties;
</script>

<template>
  <span
    class="furnace-animation"
    :class="{ 'is-open': open }"
    :style="frameStyle"
    role="img"
    :aria-label="open ? '炼炉开炉' : '炼炉闭炉'"
  ></span>
</template>

<style scoped>
.furnace-animation {
  display: inline-block;
  flex: none;
  width: 72px;
  height: 72px;
  background: center / contain no-repeat var(--furnace-0);
  animation: furnace-closed 1440ms steps(1, end) infinite;
}
.furnace-animation.is-open {
  animation: furnace-open 720ms steps(1, end) forwards;
}
@keyframes furnace-closed {
  0% {
    background-image: var(--furnace-0);
  }
  16.66% {
    background-image: var(--furnace-1);
  }
  33.33% {
    background-image: var(--furnace-2);
  }
  50% {
    background-image: var(--furnace-3);
  }
  66.66% {
    background-image: var(--furnace-4);
  }
  83.33%,
  100% {
    background-image: var(--furnace-5);
  }
}
@keyframes furnace-open {
  0% {
    background-image: var(--furnace-6);
  }
  16.66% {
    background-image: var(--furnace-7);
  }
  33.33% {
    background-image: var(--furnace-8);
  }
  50% {
    background-image: var(--furnace-9);
  }
  66.66% {
    background-image: var(--furnace-10);
  }
  83.33%,
  100% {
    background-image: var(--furnace-11);
  }
}
@media (prefers-reduced-motion: reduce) {
  .furnace-animation {
    animation: none;
    background-image: var(--furnace-0);
  }
  .furnace-animation.is-open {
    animation: none;
    background-image: var(--furnace-11);
  }
}
</style>
