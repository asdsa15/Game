<script setup lang="ts">
import type { CSSProperties } from 'vue';
import { INK_BLOOM_URLS } from '../brand-art';

const frameStyle = {
  '--ink-bloom-30': `url("${INK_BLOOM_URLS[0]}")`,
  '--ink-bloom-60': `url("${INK_BLOOM_URLS[1]}")`,
  '--ink-bloom-90': `url("${INK_BLOOM_URLS[2]}")`,
} as CSSProperties;
</script>

<template>
  <span class="ink-bloom" :style="frameStyle" aria-hidden="true"></span>
</template>

<style scoped>
.ink-bloom {
  position: absolute;
  top: 16%;
  right: 7%;
  z-index: -1;
  width: clamp(150px, 24vw, 310px);
  aspect-ratio: 1;
  background: center / contain no-repeat var(--ink-bloom-30);
  opacity: 0.42;
  pointer-events: none;
  animation: ink-bloom 720ms steps(1, end) forwards;
}
@keyframes ink-bloom {
  0% {
    background-image: var(--ink-bloom-30);
  }
  33.33% {
    background-image: var(--ink-bloom-60);
  }
  66.66%,
  100% {
    background-image: var(--ink-bloom-90);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ink-bloom {
    animation: none;
    background-image: var(--ink-bloom-90);
  }
}
</style>
