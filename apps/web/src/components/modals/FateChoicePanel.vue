<script setup lang="ts">
import { computed } from 'vue';
import { fateChoices, toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';

const game = useGame();
const choices = computed(() => fateChoices(game.state ? toLegacyView(game.state) : {}));

function pick(id: string): void {
  const previousPrompt = game.prompt;
  if (!game.dispatch('world-action', { name: 'do_fatepick', args: [id] })) return;
  if (game.prompt === previousPrompt) game.closePrompt();
}
</script>

<template>
  <section class="fate-choice" data-testid="fate-choice-panel" aria-label="命格候选">
    <p class="note">候选按本世行为排序；此选终身不换，同系后续可进阶，一生可重悟一次。</p>
    <div class="fc-grid">
      <article v-for="choice in choices" :key="choice.id">
        <h3>
          {{ choice.name }} <small>{{ choice.tag }} · 一阶</small>
        </h3>
        <p class="good">{{ choice.gain }}</p>
        <p class="danger">{{ choice.cost }}</p>
        <button
          type="button"
          :data-testid="`fate-choice-${choice.id}`"
          :disabled="game.phase !== 'play'"
          @click="pick(choice.id)"
        >
          择此道痕
        </button>
      </article>
    </div>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
  </section>
</template>

<style scoped>
.fate-choice {
  min-width: 0;
}
.fc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
  margin-top: 14px;
}
.fc-grid article {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
}
.fc-grid h3 {
  margin: 0;
  color: var(--jade-deep);
}
.fc-grid h3 small {
  color: var(--muted);
  font-size: 11px;
  font-weight: normal;
}
.fc-grid p {
  margin: 0;
  line-height: 1.65;
}
.fc-grid button {
  margin-top: auto;
  font: inherit;
  padding: 7px;
  border: 1px solid var(--jade-deep);
  border-radius: 5px;
  background: var(--jade-deep);
  color: #fff;
  cursor: pointer;
}
.fc-grid button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.good {
  color: var(--jade-deep);
}
.danger {
  color: var(--cinnabar);
}
.note,
.err {
  line-height: 1.65;
}
</style>
