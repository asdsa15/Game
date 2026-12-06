<script setup lang="ts">
/** 页签场景条：有横幅用横幅，缺图回退场景图（原 PlayView 内联样式）。 */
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
.tab-scene {
  position: relative;
  height: 82px;
  margin: -16px -16px 16px;
  overflow: hidden;
  border-bottom: 1px solid var(--edge);
  background: var(--paper2);
}
.tab-scene::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--panel-surface) 76%, transparent),
    transparent 72%
  );
}
.tab-scene :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.tab-scene :deep(.scene-image.is-loaded img) {
  opacity: 0.62;
  object-position: center 46%;
}
.tab-scene > img.tab-scene-banner {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 46%;
  opacity: 0.62;
}
.tab-scene > span {
  position: absolute;
  bottom: 10px;
  left: 16px;
  z-index: 1;
  padding: 3px 9px;
  border-left: 2px solid var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--panel-surface) 84%, transparent);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 4px;
}
</style>
