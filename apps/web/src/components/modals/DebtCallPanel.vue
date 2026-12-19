<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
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
const notice = ref('');

function pay(): void {
  if (!game.dispatch('world-action', { name: 'do_paydebt', args: [] })) return;
  const legacy = game.state ? toLegacyView(game.state) : {};
  const left = Number(legacy.debt ?? 0) + Number(legacy.arrears ?? 0);
  if (left <= 0) {
    game.closePrompt();
    return;
  }
  notice.value = game.notice || game.error || '未能还清，请稍后再试';
}
</script>

<template>
  <p>欠下的人情拖得太久，有人上门了。</p>
  <p class="note">人情债：{{ round(payload.debt) }}</p>
  <p v-if="notice" class="note" role="status" data-testid="debt-notice">{{ notice }}</p>
  <div class="prompt-actions">
    <button class="btn" data-testid="debt-pay" @click="pay">散财还情</button>
    <button class="btn ghost" data-testid="debt-hold" @click="game.closePrompt">暂且搁下</button>
  </div>
</template>
