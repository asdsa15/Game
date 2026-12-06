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
/* S7 插画卡：全宽扁条 → 16:9 圆角卡 + 底部渐变遮罩 + 标题嵌图内。 */
.tab-scene {
  position: relative;
  aspect-ratio: 16 / 9;
  max-height: 220px;
  margin: 0 0 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 18%, var(--edge-faint));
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
    transparent 38%,
    color-mix(in srgb, var(--ink) 30%, transparent) 78%,
    color-mix(in srgb, var(--ink) 52%, transparent)
  );
}
.tab-scene :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.tab-scene :deep(.scene-image.is-loaded img) {
  opacity: 1;
  object-position: center 46%;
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
  background: color-mix(in srgb, var(--ink) 34%, transparent);
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 2px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.4);
}
</style>
