<script setup lang="ts">
/**
 * 破境 / 飞升仪式正文（布局方案 L11）。
 *
 * 嵌在 GameModal 的 ritual 变体内：横幅大图由 modal 的 promptArtKey 提供，
 * 这里只出大字结果 + 诗句 + 主按钮，不重复标题与插画。数据来自 break-result payload，
 * 不新造叙事。
 */
import { computed } from 'vue';
import { useGame } from '../stores/game';

const game = useGame();

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const payload = computed(() =>
  record(game.prompt?.promptId === 'break-result' ? game.prompt.payload : null),
);
const isAscend = computed(() => String(payload.value.title ?? '').includes('道胎'));
const subtitle = computed(() => String(payload.value.sub ?? ''));
const poem = computed(() => String(payload.value.poem ?? ''));
const lifeGain = computed(() => num(payload.value.life));
</script>

<template>
  <div class="ritual-body">
    <span class="ritual-body__eyebrow">
      {{ isAscend ? 'ascension · 飞升' : 'breakthrough · 破境' }}
    </span>

    <p v-if="subtitle" class="ritual-body__subtitle">{{ subtitle }}</p>
    <p v-if="poem" class="ritual-body__poem">{{ poem }}</p>
    <p v-if="lifeGain > 0" class="ritual-body__life">寿元上限 +{{ Math.round(lifeGain) }}</p>

    <button
      class="btn ritual-body__action"
      data-testid="ritual-continue"
      @click="game.dispatch('continue-after-break')"
    >
      {{ isAscend ? '踏入新境' : '继续修行' }}
    </button>
  </div>
</template>

<style scoped>
.ritual-body {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 6px 4px 2px;
  text-align: center;
}
.ritual-body__eyebrow {
  padding: 4px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 40%, transparent);
  border-radius: 999px;
  color: var(--jade-deep);
  font-size: 11px;
  letter-spacing: 4px;
  text-transform: uppercase;
}
.ritual-body__subtitle {
  margin: 2px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: clamp(22px, 6vw, 30px);
  font-weight: 400;
  letter-spacing: 6px;
  line-height: 1.2;
}
.ritual-body__poem {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 2;
  white-space: pre-line;
}
.ritual-body__life {
  margin: 2px 0 0;
  color: var(--jade-deep);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.ritual-body__action {
  margin-top: 8px;
  min-width: 180px;
  min-height: 46px;
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 4px;
}
@media (prefers-reduced-motion: reduce) {
  .ritual-body__action {
    transition: none;
  }
}
</style>
