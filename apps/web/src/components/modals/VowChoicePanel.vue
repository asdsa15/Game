<script setup lang="ts">
import { computed } from 'vue';
import SceneImage from '../SceneImage.vue';
import { useGame } from '../../stores/game';
import type { SceneAssetKey } from '../../scene-assets';

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const payload = computed(() =>
  record(game.prompt?.promptId === 'vow-choice' ? game.prompt.payload : null),
);
const art = computed<SceneAssetKey | null>(() =>
  typeof payload.value.art === 'string' ? (payload.value.art as SceneAssetKey) : null,
);
const options = computed(() =>
  Array.isArray(payload.value.options) ? (payload.value.options as Record<string, unknown>[]) : [],
);

function choose(id: string): void {
  game.dispatch('world-action', { name: 'do_vowpick', args: [id] });
  game.closePrompt();
}
</script>

<template>
  <div class="vow-panel" data-testid="vow-panel">
    <SceneImage v-if="art" :asset-key="art" alt="" class="vow-panel__art" />
    <p class="vow-panel__text">{{ payload.text }}</p>
    <div class="vow-panel__actions">
      <button
        v-for="option in options"
        :key="String(option.id)"
        class="btn ghost"
        type="button"
        :data-testid="`vow-${String(option.id)}`"
        @click="choose(String(option.id))"
      >
        <b>{{ option.label }}</b>
        <small v-if="option.effect" class="note">{{ option.effect }}</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.vow-panel {
  display: grid;
  gap: 10px;
}
.vow-panel__art {
  width: 100%;
  max-height: 180px;
  overflow: hidden;
  border-radius: 6px;
}
.vow-panel__art :deep(img) {
  object-position: center 42%;
}
.vow-panel__text {
  margin: 0;
  line-height: 2;
}
.vow-panel__actions {
  display: grid;
  gap: 8px;
}
.vow-panel__actions .btn {
  display: grid;
  justify-items: start;
  gap: 2px;
  padding: 10px 14px;
  text-align: left;
}
</style>
