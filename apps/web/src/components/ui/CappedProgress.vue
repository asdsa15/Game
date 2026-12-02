<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    value: number;
    max: number;
    tone?: 'jade' | 'gold' | 'cinnabar';
    note?: string;
    warn?: boolean;
  }>(),
  { tone: 'jade', note: '', warn: false },
);

const percent = computed(() => {
  const max = Number(props.max);
  const value = Number(props.value);
  if (!Number.isFinite(max) || !Number.isFinite(value) || max <= 0) return 0;
  return Math.min(100, Math.max(0, (value / max) * 100));
});

const overCap = computed(() => {
  const max = Number(props.max);
  const value = Number(props.value);
  return Number.isFinite(max) && Number.isFinite(value) && max > 0 && value > max;
});

const safeMax = computed(() => {
  const max = Number(props.max);
  return Number.isFinite(max) ? Math.max(0, max) : 0;
});

const safeValue = computed(() => {
  const value = Number(props.value);
  return Number.isFinite(value) ? Math.min(safeMax.value, Math.max(0, value)) : 0;
});

const ratio = computed(() => percent.value / 100);
</script>

<template>
  <div class="wd-progress">
    <div class="wd-progress-head">
      <span class="wd-progress-label">进度</span>
      <strong class="wd-progress-value">{{ value }} / {{ max }}</strong>
    </div>
    <div
      class="wd-bar"
      :class="{ gold: tone === 'gold', cinnabar: tone === 'cinnabar' }"
      role="progressbar"
      :aria-label="note || '进度'"
      aria-valuemin="0"
      :aria-valuemax="safeMax"
      :aria-valuenow="safeValue"
      :aria-valuetext="`${value} / ${max}`"
    >
      <i class="wd-bar-fill" :style="{ '--bar-value': ratio }"></i>
    </div>
    <p v-if="note" class="wd-progress-note" :class="{ warn: warn || overCap }">{{ note }}</p>
  </div>
</template>
