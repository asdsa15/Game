<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { regionLinkageView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';

const props = defineProps<{ region: string }>();

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const view = computed(() => regionLinkageView(legacy.value, CONTENT, props.region));
const canAct = computed(() => game.phase === 'play');

function run(kind: 'sword_legacy' | 'flood', optionId: string): void {
  if (!canAct.value) return;
  const name = kind === 'sword_legacy' ? 'do_swordlegacy_choose' : 'do_floodrelief';
  if (!(WORLD_ACTIONS as readonly string[]).includes(name)) return;
  game.dispatch('world-action', { name, args: [optionId] });
}
</script>

<template>
  <section v-if="view.slots.length" class="region-linkage" data-testid="region-linkage">
    <span class="rl-title">地区联动</span>
    <article
      v-for="slot in view.slots"
      :key="slot.id"
      class="rl-card"
      :class="{ 'is-closed': !slot.open }"
      :data-testid="`region-linkage-${slot.kind}`"
    >
      <header class="rl-head">
        <b>{{ slot.title }}</b>
        <span v-if="slot.open" class="wd-badge gold">{{ slot.deadlineMonth }} 月前</span>
        <span v-else class="wd-badge ink">{{ slot.outcomeText }}</span>
      </header>
      <p class="rl-desc">{{ slot.desc }}</p>
      <p v-if="slot.kind === 'flood' && slot.open" class="rl-progress">
        沙堤 {{ slot.have }} / {{ slot.need }}
      </p>
      <div v-if="slot.options.length" class="rl-options">
        <button
          v-for="option in slot.options"
          :key="option.id"
          type="button"
          class="wd-chip rl-option"
          :disabled="!canAct || !option.available"
          :title="option.reason || option.hint"
          :data-testid="`region-linkage-${slot.kind}-${option.id}`"
          @click="run(slot.kind, option.id)"
        >
          <span>{{ option.label }}</span>
          <small>{{ option.reason || option.hint }}</small>
        </button>
      </div>
      <p v-else-if="!slot.open && slot.outcomeText" class="rl-outcome">{{ slot.outcomeText }}</p>
    </article>
  </section>
</template>

<style scoped>
.region-linkage {
  display: grid;
  gap: 8px;
  padding: 8px 10px;
  border: 1px dashed color-mix(in srgb, var(--jade) 35%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 5%, var(--paper2));
}
.rl-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--jade-deep, var(--jade));
}
.rl-card {
  display: grid;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.rl-card.is-closed {
  opacity: 0.86;
}
.rl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
.rl-desc,
.rl-progress,
.rl-outcome {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}
.rl-progress {
  color: var(--ink);
  font-weight: 600;
}
.rl-options {
  display: grid;
  gap: 6px;
}
.rl-option {
  display: grid;
  justify-items: start;
  gap: 1px;
  white-space: normal;
  text-align: left;
  height: auto;
  padding: 5px 10px;
}
.rl-option small {
  color: var(--muted);
  font-size: 11px;
}
</style>
