<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { SCENE_ASSETS, resolveSceneAsset, type SceneAssetKey } from '../scene-assets';

const props = withDefaults(
  defineProps<{
    assetKey: SceneAssetKey;
    alt?: string;
    eager?: boolean;
  }>(),
  { alt: undefined, eager: false },
);

const asset = computed(() => SCENE_ASSETS[props.assetKey]);
const source = ref<string | null>(null);
const status = ref<'loading' | 'ready' | 'missing'>('loading');
const loaded = ref(false);
let request = 0;

async function load(): Promise<void> {
  const current = ++request;
  source.value = null;
  loaded.value = false;
  status.value = 'loading';
  const resolved = await resolveSceneAsset(props.assetKey);
  if (current !== request) return;
  source.value = resolved.src;
  status.value = resolved.src ? 'ready' : 'missing';
}

watch(() => props.assetKey, load, { immediate: true });
onBeforeUnmount(() => {
  request += 1;
});

const label = computed(() => props.alt || asset.value.alt);
const fallbackLabel = computed(() => (status.value === 'loading' ? '画卷加载中' : '画卷未至'));

function onImageError(): void {
  source.value = null;
  loaded.value = false;
  status.value = 'missing';
}
</script>

<template>
  <div
    class="scene-image"
    :class="[`scene-image--${asset.shape}`, { 'is-loaded': loaded }]"
    :style="{ aspectRatio: `${asset.width} / ${asset.height}` }"
    :role="source ? undefined : 'img'"
    :aria-label="source ? undefined : `${label}（${fallbackLabel}）`"
  >
    <img
      v-if="source"
      :src="source"
      :alt="label"
      :width="asset.width"
      :height="asset.height"
      :loading="eager ? 'eager' : 'lazy'"
      decoding="async"
      :fetchpriority="eager ? 'high' : undefined"
      draggable="false"
      @load="loaded = true"
      @error="onImageError"
    />
    <div v-else class="scene-image__fallback" aria-hidden="true">
      <span class="scene-image__mark">{{ asset.mark }}</span>
      <span class="scene-image__missing">{{ fallbackLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.scene-image {
  position: relative;
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background:
    radial-gradient(circle at 50% 38%, var(--gold-dim), transparent 46%),
    linear-gradient(145deg, var(--panel-surface), var(--paper2));
  isolation: isolate;
}

.scene-image::after {
  content: '';
  position: absolute;
  inset: 7px;
  z-index: 2;
  border: 1px solid rgba(176, 138, 75, 0.24);
  border-radius: 2px;
  pointer-events: none;
}

.scene-image img {
  display: block;
  width: 100%;
  height: 100%;
  max-width: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 180ms ease;
}

.scene-image.is-loaded img {
  opacity: 1;
}

.scene-image__fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 7px;
  color: var(--jade-deep);
}

.scene-image__mark {
  display: grid;
  place-items: center;
  width: clamp(42px, 28%, 82px);
  aspect-ratio: 1;
  border: 1px solid currentColor;
  border-radius: 50%;
  font-size: clamp(20px, 6vw, 36px);
  line-height: 1;
  opacity: 0.62;
}

.scene-image__missing {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 3px;
}

.scene-image--banner .scene-image__mark {
  width: clamp(38px, 16%, 64px);
  border-radius: 6px;
}

@media (prefers-reduced-motion: reduce) {
  .scene-image img {
    transition: none;
  }
}
</style>
