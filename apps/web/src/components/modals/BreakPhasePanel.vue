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
  record(game.prompt?.promptId === 'break-phase:foundation' ? game.prompt.payload : null),
);
const rows = computed(() =>
  Array.isArray(payload.value.rows) ? (payload.value.rows as Record<string, unknown>[]) : [],
);
const art = 'front_moment_break_foundation' as SceneAssetKey;

function advance(): void {
  game.dispatch('world-action', { name: 'do_breakphase', args: [] });
  game.closePrompt();
}
</script>

<template>
  <div class="break-phase">
    <SceneImage :asset-key="art" alt="" class="break-phase__art" />
    <p class="eyebrow">立基</p>
    <p class="note">先问根基。三关未过，劫云不聚。</p>
    <ul class="break-phase__gates">
      <li v-for="row in rows" :key="String(row.id)" :class="{ blocked: !row.ok }">
        <b>{{ row.label }}</b>
        <span>{{ row.text }}</span>
        <small v-if="!row.ok">{{ row.hint }}</small>
      </li>
    </ul>
    <button class="btn" data-testid="break-phase-advance" @click="advance">立基已成，引劫</button>
  </div>
</template>

<style scoped>
.break-phase {
  display: grid;
  gap: 8px;
}
.break-phase__art {
  width: 100%;
  max-height: 170px;
  overflow: hidden;
  border-radius: 6px;
}
.break-phase__art :deep(img) {
  object-position: center 42%;
}
.eyebrow {
  color: var(--jade-deep);
  font-size: 12px;
  letter-spacing: 4px;
}
.break-phase__gates {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.break-phase__gates li {
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: var(--panel-surface);
}
.break-phase__gates li.blocked {
  border-color: var(--danger, #b45);
}
.break-phase__gates b {
  font-family: var(--font-title);
  font-size: 15px;
}
.break-phase__gates span {
  color: var(--muted);
  font-size: 12px;
}
.break-phase__gates small {
  color: var(--danger, #b45);
  font-size: 11px;
}
</style>
