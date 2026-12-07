<script setup lang="ts">
/**
 * 破境 / 飞升仪式正文（布局方案 L11 + 审美方案 S23 深底仪式页）。
 *
 * 嵌在 GameModal 的 ritual 变体内（S23：弹窗已是固定深色组），这里只出大字结果 + 诗句 + 主按钮。
 * 颜色一律用 --ritual-* 固定深色组令牌，不引用随主题翻转的 --ink/--jade-deep/--strong。
 */
import { computed } from 'vue';
import SceneImage from './SceneImage.vue';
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
const BREAK_SCENES = {
  foundation: 'front_moment_break_foundation',
  trib: 'front_moment_break_trib',
  settle: 'front_moment_break_settle',
} as const;
const breakPhase = computed<keyof typeof BREAK_SCENES>(() => {
  const raw = String(payload.value.phase ?? '');
  if (raw === 'foundation' || raw === 'trib' || raw === 'settle') return raw;
  return payload.value.fail ? 'trib' : 'settle';
});
const breakScene = computed(() => BREAK_SCENES[breakPhase.value]);
const subtitle = computed(() => String(payload.value.sub ?? ''));
const poem = computed(() => String(payload.value.poem ?? ''));
const lifeGain = computed(() => num(payload.value.life));
</script>

<template>
  <div class="ritual-body">
    <SceneImage :asset-key="breakScene" alt="" class="ritual-body__art" />
    <span class="ritual-body__eyebrow">
      {{ isAscend ? '飞升' : '破境' }}
    </span>

    <p v-if="subtitle" class="ritual-body__subtitle">{{ subtitle }}</p>
    <p v-if="poem" class="ritual-body__poem">{{ poem }}</p>
    <p v-if="lifeGain > 0" class="ritual-body__life">
      寿元上限 <b class="ritual-body__num">+{{ Math.round(lifeGain) }}</b>
    </p>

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
.ritual-body__art {
  width: 100%;
  max-height: 170px;
  overflow: hidden;
  border: 1px solid var(--ritual-edge);
  border-radius: 6px;
}
.ritual-body__art :deep(img) {
  object-position: center 42%;
}
.ritual-body__eyebrow {
  padding: 4px 12px;
  border: 1px solid var(--ritual-edge);
  border-radius: 999px;
  color: var(--ritual-num);
  font-size: 11px;
  letter-spacing: 4px;
}
.ritual-body__subtitle {
  margin: 2px 0 0;
  color: var(--ritual-num);
  font-family: var(--font-title);
  font-size: clamp(22px, 6vw, 30px);
  font-weight: 400;
  letter-spacing: 6px;
  line-height: 1.2;
}
.ritual-body__poem {
  margin: 4px 0 0;
  color: color-mix(in srgb, var(--ritual-num) 72%, transparent);
  font-size: 14px;
  line-height: 2;
  white-space: pre-line;
}
/* S24 英雄数字：寿元收益用 --fs-hero 米金大数字做"命运时刻"焦点。 */
.ritual-body__life {
  margin: 2px 0 0;
  color: color-mix(in srgb, var(--ritual-num) 82%, transparent);
  font-size: 14px;
}
.ritual-body__num {
  color: var(--ritual-num);
  font-family: var(--font-title);
  font-size: var(--fs-hero);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  vertical-align: -2px;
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
