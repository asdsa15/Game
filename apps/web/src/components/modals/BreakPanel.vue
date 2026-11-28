<script setup lang="ts">
import { computed } from 'vue';
import { toLegacyView, tribCounterView, type TribCounter } from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';
import { useGame } from '../../stores/game';
import { buildBreakModel } from '../modal-model';
import { runModalAction } from './useModalActions';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildBreakModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const trib = computed<(Record<string, unknown> & { counter: TribCounter }) | null>(() => {
  const value = legacy.value.trib;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const id = String(row.id ?? '');
  const def = (Array.isArray(CONTENT.TRIBULATION) ? CONTENT.TRIBULATION : []).find(
    (item) => (item as Record<string, unknown>).id === id,
  ) as Record<string, unknown> | undefined;
  return { ...row, ...def, counter: tribCounterView(legacy.value, id, CONTENT) };
});
const progress = computed(() => {
  const value = model.value;
  if (value.cultivation === 'shen') {
    return { current: value.xianghuo, need: value.pillarNeed, label: '香火' };
  }
  return { current: value.xiuwei, need: value.need, label: '修为' };
});
const progressPercent = computed(() => {
  const need = progress.value.need;
  return need && need > 0 ? Math.min(100, (progress.value.current / need) * 100) : 100;
});

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="break-modal modal-panel" aria-label="破境准备">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">准备项只调整状态；成功率、天劫与后果均由 core 判定。</p>
      </div>
    </div>

    <section class="modal-section break-summary">
      <div>
        <span class="modal-eyebrow">当前境界</span>
        <h3>
          {{ model.realmName }}<small v-if="model.stageName"> · {{ model.stageName }}</small>
        </h3>
      </div>
      <div class="break-progress">
        <div class="break-progress-label">
          <span>{{ progress.label }}</span>
          <b
            >{{ progress.current.toLocaleString('zh-CN') }} /
            {{ progress.need?.toLocaleString('zh-CN') ?? '圆满' }}</b
          >
        </div>
        <div
          class="break-progress-track"
          role="progressbar"
          :aria-valuenow="Math.round(progressPercent)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span :style="{ width: `${progressPercent}%` }"></span>
        </div>
      </div>
    </section>

    <section v-if="trib" class="modal-section trib-preview">
      <h3>天劫 · {{ trib.name }}</h3>
      <p>{{ trib.line }} · 验{{ trib.test }}</p>
      <p>
        克法：{{ trib.counter.text
        }}<b v-if="trib.counter.bonus"> +{{ Math.round(trib.counter.bonus * 100) }}%</b>
      </p>
      <p v-if="trib.counter.gap" class="modal-description">缺口：{{ trib.counter.gap }}</p>
      <p class="modal-description">
        若败：气血落一成、修为跌三成、锁三旬；{{ trib.counter.failCost }}
      </p>
    </section>

    <section class="modal-section">
      <h3>地利</h3>
      <div class="modal-option-grid">
        <button
          v-for="option in model.places"
          :key="option.value"
          type="button"
          class="modal-option"
          :class="{ on: option.selected }"
          :disabled="!canAct || !!option.action?.disabledReason"
          @click="run(option.action)"
        >
          <b>{{ option.label }}</b>
          <span>{{ option.selected ? '已选择' : '点击准备' }}</span>
        </button>
      </div>
    </section>

    <section class="modal-section">
      <h3>丹药</h3>
      <div class="modal-option-grid">
        <button
          v-for="option in model.pills"
          :key="option.value"
          type="button"
          class="modal-option"
          :class="{ on: option.selected }"
          :disabled="!canAct || !!option.disabledReason"
          :title="option.disabledReason"
          @click="run(option.action)"
        >
          <b>{{ option.label }}</b>
          <span>{{
            option.disabledReason ?? (option.selected ? '已选择' : option.description || '点击准备')
          }}</span>
        </button>
      </div>
    </section>

    <section class="modal-section">
      <h3>护法</h3>
      <div class="modal-option-grid">
        <button
          v-for="option in model.guards"
          :key="option.value"
          type="button"
          class="modal-option"
          :class="{ on: option.selected }"
          :disabled="!canAct || !!option.action?.disabledReason"
          @click="run(option.action)"
        >
          <b>{{ option.label }}</b>
          <span>{{ option.selected ? '已选择' : option.description || '点击准备' }}</span>
        </button>
      </div>
    </section>

    <section class="modal-section quench-box">
      <div>
        <span class="modal-eyebrow">淬体 {{ model.quenchLevel }} 阶</span>
        <h3>{{ model.quenchNext ? `下一阶 · ${model.quenchNext.name}` : '已至不漏' }}</h3>
        <p v-if="model.quenchNext" class="modal-description">
          灵石 {{ model.quenchNext.stones.toLocaleString('zh-CN') }} ·
          {{ model.quenchNext.herbName }} {{ model.quenchNext.herbOwned }} /
          {{ model.quenchNext.herbNeed }}
        </p>
        <p v-else class="modal-description">当前体魄已淬至尽头。</p>
      </div>
      <button
        type="button"
        class="modal-button"
        :disabled="!canAct || !!model.quenchAction.disabledReason"
        :title="model.quenchAction.disabledReason"
        @click="run(model.quenchAction)"
      >
        {{ model.quenchAction.disabledReason ?? model.quenchAction.label }}
      </button>
    </section>

    <button
      type="button"
      class="modal-button modal-primary-action"
      :disabled="!canAct"
      @click="run(model.breakAction)"
    >
      {{ model.breakAction.label }}
    </button>
  </section>
</template>
