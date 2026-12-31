<script setup lang="ts">
/**
 * C3 · 护运目标型战斗演武卡（对应总方案 §5.9）。
 * 纯只读沙盒演武，直接驱动 core 的 `createEscortPuzzle` / `stepEscort`；
 * 不消耗真实材料、气血、灵石或随机数。
 */
import { computed, ref } from 'vue';
import { createEscortPuzzle, stepEscort, type EscortAction, type EscortState } from '@wendao/core';

const variant = ref<'A' | 'B'>('A');
const state = ref<EscortState>(createEscortPuzzle('A'));

const currentThreat = computed(() =>
  state.value.status === 'ongoing' ? state.value.threats[state.value.threatIndex] ?? null : null,
);

const statusLabel = computed(() => {
  switch (state.value.status) {
    case 'arrived_full':
      return '护运完满抵达';
    case 'arrived_partial':
      return `部分抵达（余 ${state.value.cargo}/${state.value.initialCargo} 份）`;
    case 'cargo_lost':
      return '药箱已空 · 护运失利';
    case 'dead':
      return '替挡力竭 · 濒死';
    default:
      return `进行中 · 第 ${state.value.clock} / ${state.value.safeAt} 拍`;
  }
});

function switchVariant(next: 'A' | 'B'): void {
  variant.value = next;
  state.value = createEscortPuzzle(next);
}

function act(action: EscortAction): void {
  state.value = stepEscort(state.value, action);
}

function reset(): void {
  state.value = createEscortPuzzle(variant.value);
}
</script>

<template>
  <section class="ep-card" data-testid="escort-practice-card" aria-label="护运演武">
    <header class="ep-head">
      <div>
        <h4>护运演武 · 青岳药箱</h4>
        <small>不耗真实气血与药材，专练先读威胁再定次序</small>
      </div>
      <div class="ep-switches" role="group" aria-label="局式">
        <button
          type="button"
          class="ep-chip"
          :class="{ on: variant === 'A' }"
          data-testid="escort-variant-A"
          @click="switchVariant('A')"
        >
          甲局（先轻后重）
        </button>
        <button
          type="button"
          class="ep-chip"
          :class="{ on: variant === 'B' }"
          data-testid="escort-variant-B"
          @click="switchVariant('B')"
        >
          乙局（先重后轻）
        </button>
      </div>
    </header>

    <div class="ep-stats">
      <span><b>药量</b> {{ state.cargo }}/{{ state.initialCargo }}</span>
      <span><b>耐久</b> {{ state.durability }}</span>
      <span><b>护印</b> {{ state.wardLayers }} 层</span>
      <span><b>气血</b> {{ state.playerHp }}</span>
    </div>

    <div v-if="currentThreat" class="ep-threat" data-testid="escort-current-threat">
      <strong>第 {{ currentThreat.at }} 拍威胁：</strong>
      <span>{{ currentThreat.label }}（{{ currentThreat.damage }} 伤）指向药箱</span>
    </div>
    <div v-else class="ep-result" :class="`is-${state.status}`" data-testid="escort-result">
      <b>{{ statusLabel }}</b>
      <span> · 剩余气血 {{ state.playerHp }} · 护印 {{ state.wardLayers }} 层</span>
    </div>

    <div v-if="state.status === 'ongoing'" class="ep-actions">
      <button
        type="button"
        class="btn sm"
        :disabled="state.wardLayers < 1"
        data-testid="escort-act-ward"
        @click="act('ward')"
      >
        启用护印（余 {{ state.wardLayers }}）
      </button>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="escort-act-bodyguard"
        @click="act('bodyguard')"
      >
        替箱承击（−{{ currentThreat?.damage ?? 0 }} 血）
      </button>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="escort-act-wait"
        @click="act('wait')"
      >
        放弃保护（损半数货）
      </button>
    </div>
    <div v-else class="ep-actions">
      <button type="button" class="btn sm" data-testid="escort-reset" @click="reset">
        重演本局
      </button>
    </div>

    <ul v-if="state.history.length" class="ep-history">
      <li v-for="(item, idx) in state.history" :key="idx">
        第 {{ item.at }} 拍 · {{ item.note }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ep-card {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--jade) 32%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 4%, var(--paper));
}
.ep-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ep-head h4 {
  margin: 0;
  color: var(--jade-deep);
  font-size: 13.5px;
}
.ep-head small {
  color: var(--muted);
  font-size: 11px;
}
.ep-switches,
.ep-stats,
.ep-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.ep-chip {
  padding: 2px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper);
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.ep-chip.on {
  border-color: var(--jade);
  color: var(--jade-deep);
  font-weight: 600;
}
.ep-stats {
  font-size: 12px;
  color: var(--ink);
}
.ep-stats b {
  color: var(--muted);
  font-weight: 500;
}
.ep-threat {
  padding: 6px 9px;
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 14%, var(--paper));
  font-size: 12px;
  color: var(--strong);
}
.ep-result {
  padding: 6px 9px;
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper));
  font-size: 12px;
  color: var(--jade-deep);
}
.ep-result.is-dead,
.ep-result.is-cargo_lost {
  background: color-mix(in srgb, var(--cinnabar) 10%, var(--paper));
  color: var(--cinnabar);
}
.ep-history {
  margin: 0;
  padding-left: 16px;
  font-size: 11.5px;
  color: var(--muted);
  display: grid;
  gap: 2px;
}
</style>
