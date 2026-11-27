<script setup lang="ts">
import { computed } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildEncounterModel } from '../modal-model';
import { runModalAction } from './useModalActions';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildEncounterModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const hasContent = computed(
  () =>
    model.value.pending ||
    model.value.vengeance ||
    !!model.value.eventTitle ||
    !!model.value.eventDescription ||
    !!model.value.unknownAction,
);

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="encounter-modal modal-panel" aria-label="奇遇与事件">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">机缘与旧怨只通过已登记的世界动作处理。</p>
      </div>
    </div>

    <template v-if="hasContent">
      <section v-if="model.pending" class="modal-section encounter-story">
        <span class="modal-eyebrow">奇遇</span>
        <h3>{{ model.title }}</h3>
        <p v-if="model.poem" class="encounter-poem">{{ model.poem }}</p>
        <p class="encounter-text">{{ model.description }}</p>
        <div v-if="model.options.length" class="modal-action-list">
          <button
            v-for="option in model.options"
            :key="option.id"
            type="button"
            class="modal-choice"
            :disabled="!canAct || !option.action || !!option.action?.disabledReason"
            @click="run(option.action)"
          >
            <b>{{ option.label }}</b>
            <span>{{ option.effect || (option.action ? '回应此缘' : '未知动作，暂不可用') }}</span>
          </button>
        </div>
        <p v-else class="modal-empty">此奇遇暂无可执行选项。</p>
      </section>

      <section v-if="model.vengeance" class="modal-section vengeance-box">
        <span class="modal-eyebrow">旧怨</span>
        <h3>{{ model.vengeanceSource }}寻上门来</h3>
        <p class="modal-description">一战可雪旧恨，也可破财平息；取舍在你。</p>
        <div class="modal-inline-actions">
          <button
            v-for="action in model.vengeanceActions"
            :key="action.command + action.args[0]"
            type="button"
            class="modal-button"
            :disabled="!canAct || !!action.disabledReason"
            @click="run(action)"
          >
            {{ action.label }}
          </button>
        </div>
      </section>

      <section v-if="model.eventTitle" class="modal-section">
        <span class="modal-eyebrow">事件</span>
        <h3>{{ model.eventTitle }}</h3>
        <p v-if="model.eventDescription" class="encounter-text">{{ model.eventDescription }}</p>
        <button
          v-if="model.eventAction"
          type="button"
          class="modal-button"
          :disabled="!canAct || !!model.eventAction.disabledReason"
          @click="run(model.eventAction)"
        >
          {{ model.eventAction.label }}
        </button>
      </section>

      <p v-if="model.unknownAction" class="modal-message error" role="alert">
        未知事件动作「{{ model.unknownAction }}」已降级，不会发送给 core。
      </p>
    </template>
    <p v-else class="modal-empty">此刻风平浪静，没有待处理的奇遇或事件。</p>
  </section>
</template>
