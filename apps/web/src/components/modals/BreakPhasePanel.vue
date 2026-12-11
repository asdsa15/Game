<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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
const mode = computed(() => String(payload.value.mode ?? 'xian'));
const initialPath = computed<'xian' | 'shen'>(() =>
  payload.value.gatePath === 'shen' || mode.value === 'shen' ? 'shen' : 'xian',
);
const selectedPath = ref<'xian' | 'shen'>(initialPath.value);
watch(initialPath, (val) => {
  selectedPath.value = val;
});

const xianRows = computed(() =>
  Array.isArray(payload.value.rows) ? (payload.value.rows as Record<string, unknown>[]) : [],
);
const shenRows = computed(() =>
  Array.isArray(payload.value.shenRows)
    ? (payload.value.shenRows as Record<string, unknown>[])
    : [],
);
const displayRows = computed(() =>
  selectedPath.value === 'shen' && shenRows.value.length ? shenRows.value : xianRows.value,
);
const shenBlocked = computed(() => shenRows.value.some((row) => !row.ok));
const shenRealm = computed(() => {
  const row = record(payload.value.shenRealm);
  return typeof row.equivalent === 'string' ? row : null;
});
const art = 'front_moment_break_foundation' as SceneAssetKey;

function advance(): void {
  const path = mode.value === 'shen' ? 'shen' : selectedPath.value;
  if (mode.value !== 'both' || !shenBlocked.value || path === 'xian') {
    game.closePrompt();
  }
  game.dispatch('world-action', { name: 'do_breakphase', args: [path] });
}
</script>

<template>
  <div class="break-phase" data-testid="break-phase-foundation">
    <SceneImage :asset-key="art" alt="" class="break-phase__art" />
    <p class="eyebrow">{{ selectedPath === 'shen' ? '立愿' : '立基' }}</p>
    <p class="note">
      {{
        selectedPath === 'shen'
          ? '先问香火与愿心：柱位、虔诚、庙制齐备，方得显圣。'
          : '先问根基。三关未过，劫云不聚。'
      }}
    </p>
    <div v-if="mode === 'both' && shenRows.length" class="break-phase__switch" role="group">
      <button
        type="button"
        class="wd-chip"
        :class="{ on: selectedPath === 'xian' }"
        data-testid="break-path-xian"
        @click="selectedPath = 'xian'"
      >
        仙道 · 立基
      </button>
      <button
        type="button"
        class="wd-chip"
        :class="{ on: selectedPath === 'shen' }"
        data-testid="break-path-shen"
        @click="selectedPath = 'shen'"
      >
        神道 · 立愿（神性 +5）
      </button>
    </div>
    <p v-if="selectedPath === 'shen' && shenRealm" class="break-phase__realm">
      {{ shenRealm.pillarName }} → 折抵「{{ shenRealm.equivalent }}」
    </p>
    <ul class="break-phase__gates">
      <li v-for="row in displayRows" :key="String(row.id)" :class="{ blocked: !row.ok }">
        <b>{{ row.label }}</b>
        <span>{{ row.text }}</span>
        <small v-if="!row.ok">{{ row.hint }}</small>
      </li>
    </ul>
    <button
      class="btn"
      data-testid="break-phase-advance"
      :disabled="selectedPath === 'shen' && shenBlocked"
      @click="advance"
    >
      {{ selectedPath === 'shen' ? '立愿既成，显圣' : '立基已成，引劫' }}
    </button>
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
.break-phase__switch {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.break-phase__realm {
  margin: 0;
  color: var(--gold);
  font-size: 12px;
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
