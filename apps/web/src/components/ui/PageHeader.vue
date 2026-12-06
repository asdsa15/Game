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
/* S21 插画承接：banner 不再整层降透明（旧 opacity:.58 会冲淡画面且无边缘过渡），
   改为满饱和底图 + 底部「纸色渐变到透明」双层承接，标题区文字走独立遮罩保证 ≥4.5 对比。
   不做降饱和/水墨化（生图定稿铁律）。 */
.wd-pagehead-banner {
  position: absolute;
  inset: 0;
  z-index: -2;
  background-size: cover;
  background-position: center 42%;
}
/* 承接层：底部向纸面渐隐，左右也略收边，插画与纸底自然共处。 */
.wd-pagehead-banner::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, transparent 0%, transparent 34%, var(--panel-surface) 100%),
    linear-gradient(
      90deg,
      color-mix(in srgb, var(--panel-surface) 40%, transparent),
      transparent 22%,
      transparent 78%,
      color-mix(in srgb, var(--panel-surface) 40%, transparent)
    );
}
</style>
