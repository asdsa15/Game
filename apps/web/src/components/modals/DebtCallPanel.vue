<script setup lang="ts">
import { computed } from 'vue';
import { useGame } from '../../stores/game';

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const round = (value: unknown): string => Math.round(Number(value) || 0).toLocaleString('zh-CN');
const payload = computed(() => {
  const prompt = game.prompt;
  return prompt?.promptId === 'debt-call' ? record(prompt.payload) : {};
});
</script>

<template>
  <p>欠下的人情拖得太久，有人上门了。</p>
  <p class="note">人情债：{{ round(payload.debt) }}</p>
  <div class="prompt-actions">
    <button
      class="btn"
      data-testid="debt-pay"
      @click="game.dispatch('world-action', { name: 'do_paydebt', args: [] })"
    >
      散财还情
    </button>
    <button class="btn ghost" @click="game.closePrompt">暂且搁下</button>
  </div>
</template>
