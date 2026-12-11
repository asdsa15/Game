<script setup lang="ts">
import { computed } from 'vue';
import { useGame } from '../../stores/game';

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const payload = computed(() =>
  record(game.prompt?.promptId === 'yinsi-arrest' ? game.prompt.payload : null),
);

function choose(choice: 'bribe' | 'repent' | 'defy' | 'surrender'): void {
  game.dispatch('world-action', { name: 'do_yinsi', args: [choice] });
  game.closePrompt();
}
</script>

<template>
  <div class="yinsi-arrest" data-testid="yinsi-arrest-panel">
    <p class="yinsi-arrest__desc">
      司刑真官与祀部差役已至庙门前，账册摊开，正待问清这一愿、那一场显圣的来路。
    </p>
    <p class="note">
      当前业力 {{ Math.round(Number(payload.karma ?? 0)) }} · 香火
      {{ Math.round(Number(payload.xianghuo ?? 0)) }} · 灵石
      {{ Math.round(Number(payload.stones ?? 0)) }}
    </p>
    <div class="yinsi-arrest__actions">
      <button type="button" class="btn ghost sm" data-testid="yinsi-bribe" @click="choose('bribe')">
        散香打点（300 香火 · 400 灵石）
      </button>
      <button
        type="button"
        class="btn jade sm"
        data-testid="yinsi-repent"
        @click="choose('repent')"
      >
        清庙转正（半数香火 · 消业 120）
      </button>
      <button type="button" class="btn sm" data-testid="yinsi-defy" @click="choose('defy')">
        以邪火抗法
      </button>
      <button
        type="button"
        class="btn danger sm"
        data-testid="yinsi-surrender"
        @click="choose('surrender')"
      >
        束手受审（淫祀之殇）
      </button>
    </div>
  </div>
</template>

<style scoped>
.yinsi-arrest {
  display: grid;
  gap: 10px;
}
.yinsi-arrest__desc {
  margin: 0;
  line-height: 1.7;
}
.yinsi-arrest__actions {
  display: grid;
  gap: 8px;
}
</style>
