<script setup lang="ts">
/**
 * 水墨舆图古印圆标（P1 据点视觉标杆）：
 * 展示单字古印（宗/市/村/府/药/谷/径/原/祠/驿），支持黛青双环选中态与朱砂联动事件徽点。
 */
import { computed } from 'vue';

const props = defineProps<{
  id: string;
  name: string;
  kind: string;
  selected: boolean;
  x: number;
  y: number;
  eventBadge?: string | null;
}>();

const emit = defineEmits<{
  select: [id: string];
}>();

const KIND_CHAR: Record<string, string> = {
  sect: '宗',
  market: '市',
  village: '村',
  cave: '府',
  dungeon_gate: '谷',
  ruin: '祠',
  danger: '原',
  spirit_land: '灵',
};

const sealChar = computed(() => {
  if (props.name.includes('药')) return '药';
  if (props.name.includes('驿')) return '驿';
  if (props.name.includes('径')) return '径';
  return KIND_CHAR[props.kind] ?? props.name.slice(0, 1);
});
</script>

<template>
  <button
    type="button"
    class="landmark-pin"
    :class="{ 'is-selected': selected, 'has-event': !!eventBadge }"
    :style="{ left: `${x}%`, top: `${y}%` }"
    :aria-pressed="selected"
    :data-testid="`base-node-${id}`"
    :title="eventBadge ? `${name} · ${eventBadge}` : name"
    @click="emit('select', id)"
  >
    <span class="pin-ring" aria-hidden="true">
      <span class="pin-char">{{ sealChar }}</span>
      <span v-if="eventBadge" class="pin-dot" aria-hidden="true" />
    </span>
    <span class="pin-label">{{ name }}</span>
  </button>
</template>

<style scoped>
.landmark-pin {
  position: absolute;
  transform: translate(-50%, -50%);
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 2px;
  border: 0;
  background: transparent;
  cursor: pointer;
  z-index: 2;
  transition: transform 0.18s ease;
}
.landmark-pin:hover,
.landmark-pin:focus-visible {
  transform: translate(-50%, -54%);
  z-index: 4;
  outline: none;
}
.landmark-pin.is-selected {
  z-index: 5;
}
.pin-ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--paper) 94%, transparent);
  border: 1.5px solid color-mix(in srgb, var(--ink) 38%, var(--edge));
  box-shadow: 0 2px 8px rgba(18, 28, 26, 0.14);
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    background 0.18s ease;
}
.landmark-pin.is-selected .pin-ring {
  background: var(--jade-deep);
  border-color: var(--jade-deep);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--paper) 92%, transparent),
    0 0 0 5px var(--jade),
    0 4px 12px rgba(18, 52, 46, 0.24);
}
.pin-char {
  font-family: var(--font-title);
  font-size: 15px;
  line-height: 1;
  color: var(--strong);
}
.landmark-pin.is-selected .pin-char {
  color: var(--paper);
}
.pin-dot {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--cinnabar, #b83b2a);
  border: 1.5px solid var(--paper);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--cinnabar, #b83b2a) 28%, transparent);
}
.pin-label {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--edge) 75%, transparent);
  color: var(--strong);
  font-size: 11px;
  line-height: 1.35;
  white-space: nowrap;
  box-shadow: 0 1px 4px rgba(18, 28, 26, 0.08);
}
.landmark-pin.is-selected .pin-label {
  background: var(--jade-deep);
  border-color: var(--jade-deep);
  color: var(--paper);
  font-weight: 600;
}
</style>
