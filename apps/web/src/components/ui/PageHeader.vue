<script setup lang="ts">
import { computed } from 'vue';
import SceneImage from '../SceneImage.vue';
import type { SceneAssetKey } from '../../scene-assets';
import { resolveUiBanner, type UiBannerKey } from '../../ui-art';

/**
 * 统一页头（规格书 §5.4 / 契约 A5）：每页只保留一个完整页头。
 * 场景型：120–160px 横幅 + 页面名 + 一句短描述，长文本与关键数值仍落在下方稳定纸面；
 * 数据型（无 artKey）：纯纸面标题行，不放插画。
 * banner 取 ui-art 注册表横幅（优先），缺图回退 artKey 场景图；
 * SceneImage 自带「画卷未至」回退，不白屏。
 */
const props = withDefaults(
  defineProps<{
    title: string;
    note?: string;
    artKey?: SceneAssetKey | '';
    banner?: UiBannerKey | '';
  }>(),
  { note: '', artKey: '', banner: '' },
);

const bannerSrc = computed(() => (props.banner ? resolveUiBanner(props.banner) : null));
const sceneFallback = computed(() => (bannerSrc.value ? '' : props.artKey));
</script>

<template>
  <header
    class="wd-pagehead"
    :class="{ 'is-scene': !!artKey || !!bannerSrc, 'is-banner': !!bannerSrc }"
  >
    <div
      v-if="bannerSrc"
      class="wd-pagehead-banner"
      :style="{ backgroundImage: `url('${bannerSrc}')` }"
      aria-hidden="true"
    ></div>
    <div v-else-if="sceneFallback" class="wd-pagehead-art" aria-hidden="true">
      <SceneImage :asset-key="sceneFallback as SceneAssetKey" :alt="title" />
    </div>
    <div class="wd-pagehead-copy">
      <h2>{{ title }}</h2>
      <p v-if="note">{{ note }}</p>
    </div>
    <div v-if="$slots.side" class="wd-pagehead-side">
      <slot name="side" />
    </div>
  </header>
</template>

<style scoped>
.wd-pagehead-banner {
  position: absolute;
  inset: 0;
  z-index: -1;
  background-size: cover;
  background-position: center 42%;
  opacity: 0.58;
}
</style>
