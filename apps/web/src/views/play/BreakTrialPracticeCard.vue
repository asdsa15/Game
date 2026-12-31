<script setup lang="ts">
/**
 * C4 · 大境界亲自过关试炼演武卡（对应总方案 §3.3）。
 * 纯只读沙盒演武，直接驱动 core 的 `createBreakTrial` / `stepBreakTrial`；
 * 不消耗真实修为、丹药、照应或随机数。
 */
import { computed, ref } from 'vue';
import {
  createBreakTrial,
  stepBreakTrial,
  type BreakTrialAction,
  type BreakTrialRisk,
  type BreakTrialState,
} from '@wendao/core';

const prepCount = ref(1);
const hasMitigation = ref(true);
const riskPreset = ref<'double' | 'mixed'>('double');

function buildRisks(): BreakTrialRisk[] {
  return riskPreset.value === 'double'
    ? ['peril', 'peril', 'steady']
    : ['steady', 'peril', 'peril'];
}

const state = ref<BreakTrialState>(
  createBreakTrial({
    risks: buildRisks(),
    prepCount: prepCount.value,
    hasWarmthOrFavor: hasMitigation.value,
  }),
);

const currentRisk = computed(() =>
  state.value.status === 'ongoing' ? (state.value.risks[state.value.step] ?? 'steady') : null,
);

const statusLabel = computed(() => {
  if (state.value.status === 'success') return '破境试炼过关';
  if (state.value.status === 'fail') return '失稳越线 · 试炼失败';
  if (state.value.status === 'retreat')
    return `已收功（保留 ${Math.round(state.value.keepXiuweiRatio * 100)}% 修为）`;
  return `第 ${state.value.step + 1} / ${state.value.risks.length} 步`;
});

function reset(): void {
  state.value = createBreakTrial({
    risks: buildRisks(),
    prepCount: prepCount.value,
    hasWarmthOrFavor: hasMitigation.value,
  });
}

function act(action: BreakTrialAction): void {
  state.value = stepBreakTrial(state.value, action);
}
</script>

<template>
  <section class="bt-card" data-testid="break-trial-practice-card" aria-label="破境试炼演武">
    <header class="bt-head">
      <div>
        <h4>破境试炼演武 · 三步渡关</h4>
        <small>需 3 点进展，失稳满 2 次即败；先抵消 → 再判败 → 最后判成</small>
      </div>
      <div class="bt-switches">
        <button
          type="button"
          class="bt-chip"
          :class="{ on: riskPreset === 'double' }"
          @click="
            riskPreset = 'double';
            reset();
          "
        >
          连凶局
        </button>
        <button
          type="button"
          class="bt-chip"
          :class="{ on: riskPreset === 'mixed' }"
          @click="
            riskPreset = 'mixed';
            reset();
          "
        >
          稳后凶局
        </button>
      </div>
    </header>

    <div class="bt-config">
      <label class="bt-toggle">
        <input v-model="hasMitigation" type="checkbox" @change="reset" />
        <span>带温养 / 护法照应（抵消 1 次失稳）</span>
      </label>
      <label class="bt-toggle">
        <input
          type="checkbox"
          :checked="prepCount > 0"
          @change="
            prepCount = ($event.target as HTMLInputElement).checked ? 1 : 0;
            reset();
          "
        />
        <span>带 1 项稳行准备（丹药）</span>
      </label>
    </div>

    <div class="bt-stats">
      <span><b>进展</b> {{ state.progress }}/{{ state.needProgress }}</span>
      <span><b>失稳</b> {{ state.instability }}/{{ state.maxInstability }}</span>
      <span><b>准备</b> {{ state.prepCount }}</span>
      <span><b>抵消</b> {{ state.mitigationLeft }}</span>
    </div>

    <div v-if="currentRisk" class="bt-risk" :class="`is-${currentRisk}`">
      <strong>{{ statusLabel }} · 当步征兆：</strong>
      <span>{{ currentRisk === 'peril' ? '凶险（求进将失稳 +1）' : '平稳（求进无失稳）' }}</span>
    </div>
    <div v-else class="bt-result" :class="`is-${state.status}`" data-testid="break-trial-result">
      <b>{{ statusLabel }}</b>
      <span>
        · 进展 {{ state.progress }}/{{ state.needProgress }} · 失稳 {{ state.instability }}/{{
          state.maxInstability
        }}</span
      >
    </div>

    <div v-if="state.status === 'ongoing'" class="bt-actions">
      <button type="button" class="btn sm" data-testid="break-trial-push" @click="act('push')">
        求进（进展 +2）
      </button>
      <button
        type="button"
        class="btn ghost sm"
        :disabled="state.prepCount < 1"
        data-testid="break-trial-steady"
        @click="act('steady')"
      >
        稳行（耗准备，进展 +1）
      </button>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="break-trial-retreat"
        @click="act('retreat')"
      >
        主动收功
      </button>
    </div>
    <div v-else class="bt-actions">
      <button type="button" class="btn sm" data-testid="break-trial-reset" @click="reset">
        重新推演
      </button>
    </div>

    <ul v-if="state.history.length" class="bt-history">
      <li v-for="(item, idx) in state.history" :key="idx">
        第 {{ item.step }} 步（{{ item.risk === 'peril' ? '凶' : '稳' }}）· {{ item.note }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.bt-card {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 40%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 5%, var(--paper));
}
.bt-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.bt-head h4 {
  margin: 0;
  color: var(--strong);
  font-size: 13.5px;
}
.bt-head small {
  color: var(--muted);
  font-size: 11px;
}
.bt-switches,
.bt-config,
.bt-stats,
.bt-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.bt-chip {
  padding: 2px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper);
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.bt-chip.on {
  border-color: var(--gold);
  color: var(--strong);
  font-weight: 600;
}
.bt-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--muted);
  cursor: pointer;
}
.bt-stats {
  font-size: 12px;
  color: var(--ink);
}
.bt-stats b {
  color: var(--muted);
  font-weight: 500;
}
.bt-risk {
  padding: 6px 9px;
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 8%, var(--paper));
  font-size: 12px;
}
.bt-risk.is-peril {
  background: color-mix(in srgb, var(--cinnabar) 10%, var(--paper));
  color: var(--cinnabar);
}
.bt-result {
  padding: 6px 9px;
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper));
  color: var(--jade-deep);
  font-size: 12px;
}
.bt-result.is-fail {
  background: color-mix(in srgb, var(--cinnabar) 10%, var(--paper));
  color: var(--cinnabar);
}
.bt-history {
  margin: 0;
  padding-left: 16px;
  font-size: 11.5px;
  color: var(--muted);
  display: grid;
  gap: 2px;
}
</style>
