<script setup lang="ts">
/** 页签场景条：全宽全景横幅，有横幅用横幅，缺图回退场景图。 */
import SceneImage from '../../components/SceneImage.vue';
import type { SceneAssetKey } from '../../scene-assets';

withDefaults(
  defineProps<{
    banner?: string | null;
    fallbackKey: SceneAssetKey;
    alt: string;
    label: string;
  }>(),
  { banner: null },
);
</script>

<template>
  <div class="tab-scene" aria-hidden="true">
    <img v-if="banner" class="tab-scene-banner" :src="banner" alt="" draggable="false" />
    <SceneImage v-else :asset-key="fallbackKey" :alt="alt" />
    <span>{{ label }}</span>
  </div>
</template>

<style scoped>
/* 全宽圆角景条：显式 width: 100% 与定高，避免 aspect-ratio + max-height 在宽屏缩成左偏窄块。 */
.tab-scene {
  position: relative;
  width: 100%;
  height: clamp(128px, 16vw, 168px);
  margin: 0 0 12px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge-faint));
  border-radius: var(--radius-card);
  background: var(--paper2);
  box-shadow: var(--shadow-1);
}
.tab-scene::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    transparent 34%,
    color-mix(in srgb, var(--ink) 28%, transparent) 74%,
    color-mix(in srgb, var(--ink) 56%, transparent)
  );
}
.tab-scene :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.tab-scene :deep(.scene-image img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 46%;
}
.tab-scene :deep(.scene-image.is-loaded img) {
  opacity: 1;
}
.tab-scene > img.tab-scene-banner {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 46%;
  opacity: 1;
}
.tab-scene > span {
  position: absolute;
  bottom: 12px;
  left: 16px;
  z-index: 1;
  padding: 4px 12px;
  border-left: 2px solid var(--gold-bright);
  color: #fff;
  background: color-mix(in srgb, var(--ink) 38%, transparent);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 2px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.45);
}
</style>
