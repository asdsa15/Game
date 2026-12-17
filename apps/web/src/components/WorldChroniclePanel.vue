<script setup lang="ts">
/**
 * 修真界年谱（v1.2 F2，纯展示批）：从 `worldLedger` 只读生成「这一年」。
 * 只读已折叠摘要与明细窗口内事实；无记录年份显示「无事可记」，不推测、不补写。
 */
import { computed, ref, watch } from 'vue';
import { toLegacyView, worldChronicleView } from '@wendao/core';
import { useGame } from '../stores/game';

withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const selectedYear = ref<number | undefined>(undefined);

watch(
  () => legacy.value.year,
  () => {
    selectedYear.value = undefined;
  },
);

const view = computed(() => worldChronicleView(legacy.value, selectedYear.value));
const years = computed(() => view.value.years.map((row) => row.year));

function pick(year: number): void {
  selectedYear.value = year;
}
function step(direction: -1 | 1): void {
  const list = years.value;
  if (!list.length) return;
  const current = view.value.selectedYear ?? list[0]!;
  const index = list.indexOf(current);
  const next = list[index + direction];
  if (next !== undefined) selectedYear.value = next;
}
</script>

<template>
  <section
    class="world-chronicle"
    :class="{ 'is-embedded': embedded }"
    :data-testid="view.selectedYear !== null ? `chronicle-${view.selectedYear}` : 'chronicle-empty'"
    aria-label="修真界年谱"
  >
    <header class="wc-head">
      <div>
        <span class="wc-eyebrow">修真界年谱</span>
        <h3>{{ view.selectedYear !== null ? `${view.selectedYear} 年` : '这一年' }}</h3>
      </div>
      <div v-if="years.length" class="wc-nav">
        <button
          type="button"
          class="btn ghost sm"
          :disabled="years.indexOf(view.selectedYear ?? years[0]!) <= 0"
          @click="step(-1)"
        >
          前一年
        </button>
        <button
          type="button"
          class="btn ghost sm"
          :disabled="years.indexOf(view.selectedYear ?? years[0]!) >= years.length - 1"
          @click="step(1)"
        >
          后一年
        </button>
      </div>
    </header>

    <div v-if="years.length" class="wc-years" role="tablist" aria-label="年谱年份">
      <button
        v-for="year in years"
        :key="year"
        type="button"
        role="tab"
        class="wc-year"
        :class="{ 'is-active': view.selectedYear === year }"
        :aria-selected="view.selectedYear === year"
        @click="pick(year)"
      >
        {{ year }}
      </button>
    </div>

    <ul v-if="view.current.lines.length" class="wc-lines">
      <li v-for="(line, index) in view.current.lines" :key="index">{{ line }}</li>
    </ul>
    <p v-else class="wc-empty">无事可记</p>
  </section>
</template>

<style scoped>
.world-chronicle {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
}
.world-chronicle.is-embedded {
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0;
}
.wc-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.wc-eyebrow {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1px;
}
.wc-head h3 {
  margin: 2px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  letter-spacing: 2px;
}
.wc-nav {
  display: flex;
  gap: 6px;
}
.wc-years {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.wc-year {
  padding: 3px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--ink);
  font-size: 12px;
  cursor: pointer;
}
.wc-year.is-active {
  border-color: var(--gold);
  background: color-mix(in srgb, var(--gold) 14%, var(--paper2));
  color: var(--strong);
}
.wc-lines {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0 0 0 18px;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.75;
}
.wc-empty {
  margin: 0;
  padding: 12px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  color: var(--muted);
  font-size: 12.5px;
  text-align: center;
}
</style>
