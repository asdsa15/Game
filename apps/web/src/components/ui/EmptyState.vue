<script setup lang="ts">
/**
 * 统一空态（规格书 §6 / 契约第二批）：缺什么 → 为何值得补齐 → 一个可执行的下一步。
 * 文案取自 C 线 `empty.*`；缺键、target 不合法或残留占位符时整条回退到插槽里的旧文案，
 * 不渲染无效按钮。
 */
import { computed, ref, watch } from 'vue';
import { emptyCopy, type EmptyCopy } from '../../copy';
import { resolveUiEmpty, type UiEmptyKey } from '../../ui-art';
import { usePlayNav } from '../../play-nav';

const props = withDefaults(
  defineProps<{
    copyKey: string;
    /** C 线拆分态键，如 `empty.fudi` 的 `unlocked_empty`。 */
    variant?: string;
    /** 旧文案里的标题，仅作稳定锚点，不替代文案正文。 */
    title?: string;
    compact?: boolean;
    /** 空态纸面小插画（ui-art 注册表）；缺图自动隐去，只留文案。 */
    art?: UiEmptyKey | '';
  }>(),
  { variant: '', title: '', compact: false, art: '' },
);

const nav = usePlayNav();
const entry = computed<EmptyCopy | null>(() =>
  emptyCopy(props.copyKey, props.variant || undefined),
);
const artSrc = computed(() => (props.art ? resolveUiEmpty(props.art) : null));

function go(): void {
  const target = entry.value?.target;
  if (target) nav.go(target);
}

const artVisible = ref(true);
function hideArt(): void {
  artVisible.value = false;
}
// 换 key 复用组件时复位：小图加载失败后 artVisible 永驻 false，
// artSrc 变化（换了插画）应重新尝试渲染。
watch(artSrc, () => {
  artVisible.value = true;
});
</script>

<template>
  <div class="wd-empty" :class="{ 'is-compact': compact }" role="note">
    <img
      v-if="artSrc && artVisible"
      class="wd-empty-art"
      :src="artSrc"
      alt=""
      aria-hidden="true"
      draggable="false"
      @error="hideArt"
    />
    <b v-if="entry && title" class="wd-empty-title">{{ title }}</b>
    <p v-if="entry" class="wd-empty-text">{{ entry.text }}</p>
    <slot v-else />
    <button v-if="entry?.next" class="btn ghost sm wd-empty-cta" type="button" @click="go">
      {{ entry.next }}
    </button>
  </div>
</template>

<style scoped>
.wd-empty-art {
  width: clamp(84px, 16vw, 116px);
  height: auto;
  align-self: flex-start;
  border-radius: var(--r-card, 8px);
  opacity: 0.92;
}

.wd-empty.is-compact .wd-empty-art {
  width: 64px;
}
</style>
