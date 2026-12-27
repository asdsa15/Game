<script setup lang="ts">
/** 通用分段页签条：替代同页多节纵向堆叠，让高频信息在单屏内点选切换。 */
export interface SegmentedTabItem {
  id: string;
  label: string;
  badge?: string | number;
  tone?: 'jade' | 'gold' | 'cinnabar' | 'ink';
}

withDefaults(
  defineProps<{
    modelValue: string;
    items: readonly SegmentedTabItem[];
    size?: 'sm' | 'md';
  }>(),
  { size: 'md' },
);

defineEmits<{ 'update:modelValue': [id: string] }>();
</script>

<template>
  <div class="seg-tabs" :class="`is-${size}`" role="tablist">
    <button
      v-for="item in items"
      :key="item.id"
      type="button"
      role="tab"
      :data-testid="'seg-tab-' + item.id"
      class="seg-tab"
      :class="{ 'is-active': modelValue === item.id }"
      :aria-selected="modelValue === item.id"
      @click="$emit('update:modelValue', item.id)"
    >
      <span class="seg-tab-label">{{ item.label }}</span>
      <span
        v-if="item.badge !== undefined && item.badge !== ''"
        class="seg-tab-badge tnum"
        :class="item.tone ? `tone-${item.tone}` : 'tone-ink'"
      >
        {{ item.badge }}
      </span>
    </button>
  </div>
</template>

<style scoped>
.seg-tabs {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
  padding: 3px;
  overflow-x: auto;
  scrollbar-width: none;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper2) 86%, transparent);
}
.seg-tabs::-webkit-scrollbar {
  display: none;
}
.seg-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    color 140ms ease,
    box-shadow 140ms ease;
}
.seg-tabs.is-sm .seg-tab {
  padding: 3px 9px;
  font-size: 11.5px;
}
.seg-tab:hover:not(.is-active) {
  color: var(--strong);
  background: color-mix(in srgb, var(--panel-surface) 65%, transparent);
}
.seg-tab.is-active {
  background: var(--jade-deep, var(--jade));
  color: #fffaf0;
  font-weight: 600;
  box-shadow: 0 1px 4px rgba(15, 24, 20, 0.2);
}
.seg-tab-badge {
  padding: 0 5px;
  min-width: 17px;
  height: 16px;
  border-radius: 999px;
  display: inline-grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
.seg-tab-badge.tone-ink {
  color: var(--muted);
  background: color-mix(in srgb, var(--ink) 8%, transparent);
}
.seg-tab-badge.tone-jade {
  color: var(--jade-deep, var(--jade));
  background: color-mix(in srgb, var(--jade) 15%, transparent);
}
.seg-tab-badge.tone-gold {
  color: color-mix(in srgb, var(--gold) 72%, var(--strong));
  background: color-mix(in srgb, var(--gold) 20%, transparent);
}
.seg-tab-badge.tone-cinnabar {
  color: var(--cinnabar);
  background: color-mix(in srgb, var(--cinnabar) 16%, transparent);
}
.seg-tab.is-active .seg-tab-badge {
  color: #fffaf0;
  background: rgba(255, 250, 240, 0.24);
}
@media (prefers-reduced-motion: reduce) {
  .seg-tab {
    transition: none;
  }
}
</style>
