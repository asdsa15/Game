<script setup lang="ts">
/** 通用水墨下拉选择器：收纳筛选、排序与次要类目，减少工具栏折行占高。 */
import { computed, onMounted, onUnmounted, ref, useAttrs } from 'vue';

defineOptions({ inheritAttrs: false });

export interface InkSelectOption {
  value: string;
  label: string;
  count?: number;
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    options: readonly InkSelectOption[];
    prefix?: string;
    placeholder?: string;
    activeHighlight?: boolean;
    align?: 'left' | 'right';
  }>(),
  { prefix: '', placeholder: '选择', activeHighlight: false, align: 'right' },
);

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const attrs = useAttrs();
const accessibleLabel = computed(() =>
  typeof attrs['aria-label'] === 'string' ? attrs['aria-label'] : undefined,
);
const rootAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'aria-label')),
);

const root = ref<HTMLElement | null>(null);
const trigger = ref<HTMLButtonElement | null>(null);
const open = ref(false);
const dropUp = ref(false);
const focusIdx = ref(0);
const current = computed(() => props.options.find((opt) => opt.value === props.modelValue));
const buttonText = computed(() => current.value?.label ?? props.placeholder);

function syncPlacement(): void {
  const rect = root.value?.getBoundingClientRect();
  if (!rect) return;
  const spaceBelow = window.innerHeight - rect.bottom;
  dropUp.value = spaceBelow < 220 && rect.top > spaceBelow;
}

function openMenu(): void {
  if (!props.options.length) return;
  syncPlacement();
  const selectedIdx = props.options.findIndex((opt) => opt.value === props.modelValue);
  focusIdx.value = selectedIdx >= 0 ? selectedIdx : 0;
  open.value = true;
}

function toggleMenu(): void {
  if (open.value) open.value = false;
  else openMenu();
}

function pick(value: string): void {
  emit('update:modelValue', value);
  open.value = false;
  trigger.value?.focus();
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (!props.options.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!open.value) {
      openMenu();
    } else {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      focusIdx.value = (focusIdx.value + step + props.options.length) % props.options.length;
    }
  } else if (event.key === 'Home' && open.value) {
    event.preventDefault();
    focusIdx.value = 0;
  } else if (event.key === 'End' && open.value) {
    event.preventDefault();
    focusIdx.value = props.options.length - 1;
  } else if (event.key === 'Enter' && open.value) {
    const opt = props.options[focusIdx.value];
    if (opt) {
      event.preventDefault();
      pick(opt.value);
    }
  }
}

function onDocClick(event: MouseEvent): void {
  if (!open.value) return;
  if (root.value && !root.value.contains(event.target as Node)) open.value = false;
}

function onKeydown(event: KeyboardEvent): void {
  if (open.value && event.key === 'Escape') {
    event.stopPropagation();
    open.value = false;
    trigger.value?.focus();
  }
}

onMounted(() => {
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div
    ref="root"
    v-bind="rootAttrs"
    class="ink-select"
    :class="{ 'is-open': open, 'is-lit': activeHighlight }"
  >
    <button
      ref="trigger"
      type="button"
      class="ink-select-btn"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="accessibleLabel"
      @click.stop="toggleMenu"
      @keydown="onTriggerKeydown"
    >
      <span v-if="prefix" class="ink-select-prefix">{{ prefix }}</span>
      <span class="ink-select-val">{{ buttonText }}</span>
      <span class="ink-select-caret" aria-hidden="true">▾</span>
    </button>
    <div
      v-if="open"
      class="ink-select-menu"
      :class="[`align-${align}`, { 'is-up': dropUp }]"
      role="listbox"
      :aria-label="accessibleLabel"
    >
      <button
        v-for="(opt, idx) in options"
        :key="opt.value"
        type="button"
        role="option"
        class="ink-select-opt"
        :class="{ 'is-selected': opt.value === modelValue, 'is-active': idx === focusIdx }"
        :aria-selected="opt.value === modelValue"
        @mouseenter="focusIdx = idx"
        @click.stop="pick(opt.value)"
      >
        <span>{{ opt.label }}</span>
        <small v-if="opt.count !== undefined" class="tnum">{{ opt.count }}</small>
      </button>
    </div>
  </div>
</template>

<style scoped>
.ink-select {
  position: relative;
  display: inline-flex;
  flex: none;
}
.ink-select-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 9px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--panel-surface);
  color: var(--ink);
  font: inherit;
  font-size: 11.5px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease,
    color 140ms ease;
}
.ink-select-btn:hover,
.ink-select.is-open .ink-select-btn {
  border-color: var(--jade);
  color: var(--strong);
}
.ink-select.is-lit .ink-select-btn {
  border-color: color-mix(in srgb, var(--jade) 55%, var(--edge));
  background: color-mix(in srgb, var(--jade) 10%, var(--panel-surface));
  color: var(--jade-deep, var(--jade));
  font-weight: 600;
}
.ink-select-prefix {
  color: var(--muted);
  font-weight: 400;
}
.ink-select-caret {
  font-size: 10px;
  opacity: 0.72;
  transition: transform 140ms ease;
}
.ink-select.is-open .ink-select-caret {
  transform: rotate(180deg);
}
.ink-select-menu {
  position: absolute;
  top: calc(100% + 5px);
  z-index: 20;
  display: grid;
  gap: 2px;
  min-width: 124px;
  max-height: 240px;
  padding: 4px;
  overflow-y: auto;
  scrollbar-width: thin;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--paper);
  box-shadow: 0 8px 22px rgba(15, 20, 17, 0.18);
}
.ink-select-menu.align-left {
  left: 0;
}
.ink-select-menu.align-right {
  right: 0;
}
.ink-select-menu.is-up {
  top: auto;
  bottom: calc(100% + 5px);
}
.ink-select-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 5px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.ink-select-opt:hover,
.ink-select-opt.is-active {
  background: var(--paper2);
  color: var(--strong);
}
.ink-select-opt.is-selected {
  background: color-mix(in srgb, var(--jade) 14%, var(--paper2));
  color: var(--jade-deep, var(--jade));
  font-weight: 600;
}
.ink-select-opt small {
  color: var(--muted);
  font-size: 10.5px;
}
@media (prefers-reduced-motion: reduce) {
  .ink-select-btn,
  .ink-select-caret {
    transition: none;
  }
}
</style>
