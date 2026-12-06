<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { transmissionSceneKey } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';
import { buildEncounterModel, makeModalWorldAction } from '../modal-model';
import { runModalAction } from './useModalActions';

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildEncounterModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const pendingTxId = computed(() => {
  const value = legacy.value.pendingTx;
  if (typeof value === 'string') return value;
  return typeof record(value).id === 'string' ? String(record(value).id) : '';
});
const transmission = computed(() => {
  const rows = Array.isArray(CONTENT.TRANSMISSIONS) ? CONTENT.TRANSMISSIONS : [];
  return rows.map(record).find((row) => row.id === pendingTxId.value);
});
const transmissionScene = computed(() => transmissionSceneKey(pendingTxId.value));
const transmissionOptions = computed(() => {
  const id = pendingTxId.value;
  const raw = Array.isArray(transmission.value?.opts) ? transmission.value.opts : [];
  return raw.flatMap((value, index) => {
    const option = record(value);
    const act = typeof option.act === 'string' ? option.act : '';
    const [, owner, choice] = act.split(':');
    if (owner !== id || !choice) return [];
    const label = typeof option.t === 'string' ? option.t : `回应 ${index + 1}`;
    const effect = typeof option.eff === 'string' ? option.eff : '回应此缘';
    const action = makeModalWorldAction('do_tx', [id, choice], label, effect);
    return action ? [{ id: `${id}:${choice}`, label, effect, action }] : [];
  });
});
const hasContent = computed(
  () =>
    model.value.pending ||
    !!transmission.value ||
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
      <section v-if="transmission && transmissionScene" class="wd-section transmission-story">
        <div class="wd-section-body wd-prose">
          <span class="modal-eyebrow">碑前传道</span>
          <h3>{{ transmission.name }}</h3>
          <SceneImage :asset-key="transmissionScene" eager class="transmission-art" />
          <p v-if="transmission.poem" class="encounter-poem">{{ transmission.poem }}</p>
          <p class="encounter-text">{{ transmission.verse }}</p>
          <p v-if="transmission.hint" class="muted">{{ transmission.hint }}</p>
          <div v-if="transmissionOptions.length" class="modal-action-list">
            <button
              v-for="option in transmissionOptions"
              :key="option.id"
              type="button"
              class="modal-choice"
              :disabled="!canAct || !!option.action.disabledReason"
              :title="option.action.disabledReason"
              @click="run(option.action)"
            >
              <b>{{ option.label }}</b>
              <span>{{ option.effect }}</span>
              <small v-if="option.action.disabledReason" class="wd-badge cinnabar">
                {{ option.action.disabledReason }}
              </small>
            </button>
          </div>
        </div>
      </section>

      <section v-if="model.pending" class="wd-section encounter-story">
        <div class="wd-section-body wd-prose">
          <span class="modal-eyebrow">奇遇</span>
          <h3>{{ model.title }}</h3>
          <SceneImage
            v-if="model.encounterArt"
            :asset-key="model.encounterArt"
            :alt="model.title"
            class="encounter-art"
            eager
          />
          <p v-if="model.poem" class="encounter-poem">{{ model.poem }}</p>
          <p class="encounter-text">{{ model.description }}</p>
          <div v-if="model.options.length" class="modal-action-list">
            <button
              v-for="option in model.options"
              :key="option.id"
              type="button"
              class="modal-choice"
              :disabled="!canAct || !option.action || !!option.action?.disabledReason"
              :title="option.action?.disabledReason"
              @click="run(option.action)"
            >
              <b>{{ option.label }}</b>
              <span>{{
                option.effect || (option.action ? '回应此缘' : '未知动作，暂不可用')
              }}</span>
              <small v-if="option.action?.disabledReason" class="wd-badge cinnabar">
                {{ option.action.disabledReason }}
              </small>
            </button>
          </div>
          <p v-else class="empty">此奇遇暂无可执行选项。</p>
        </div>
      </section>

      <section v-if="model.vengeance" class="wd-section">
        <div class="wd-section-body">
          <span class="modal-eyebrow">旧怨</span>
          <h3>{{ model.vengeanceSource }}寻上门来</h3>
          <SceneImage
            v-if="model.vengeanceArt"
            :asset-key="model.vengeanceArt"
            :alt="`${model.vengeanceSource}寻仇`"
            class="encounter-art"
            eager
          />
          <p class="modal-description">一战可雪旧恨，也可破财平息；取舍在你。</p>
          <div class="modal-inline-actions">
            <button
              v-for="action in model.vengeanceActions"
              :key="action.command + action.args[0]"
              type="button"
              class="btn ghost sm"
              :disabled="!canAct || !!action.disabledReason"
              :title="action.disabledReason"
              @click="run(action)"
            >
              {{ action.label }}
              <small v-if="action.disabledReason" class="wd-badge cinnabar">
                {{ action.disabledReason }}
              </small>
            </button>
          </div>
        </div>
      </section>

      <section v-if="model.eventTitle" class="wd-section">
        <div class="wd-section-body wd-prose">
          <span class="modal-eyebrow">事件</span>
          <h3>{{ model.eventTitle }}</h3>
          <SceneImage
            v-if="model.eventArt"
            :asset-key="model.eventArt"
            :alt="model.eventTitle"
            class="encounter-art"
            eager
          />
          <p v-if="model.eventDescription" class="encounter-text">{{ model.eventDescription }}</p>
          <button
            v-if="model.eventAction"
            type="button"
            class="btn ghost sm"
            :disabled="!canAct || !!model.eventAction.disabledReason"
            :title="model.eventAction.disabledReason"
            @click="run(model.eventAction)"
          >
            {{ model.eventAction.label }}
            <small v-if="model.eventAction.disabledReason" class="wd-badge cinnabar">
              {{ model.eventAction.disabledReason }}
            </small>
          </button>
        </div>
      </section>

      <p v-if="model.unknownAction" class="modal-message error" role="alert">
        未知事件动作「{{ model.unknownAction }}」已降级，不会发送给 core。
      </p>
    </template>
    <p v-else class="empty">此刻风平浪静，没有待处理的奇遇或事件。</p>
  </section>
</template>

<style scoped>
.encounter-modal .wd-section:first-of-type {
  margin-top: 0;
}
.transmission-art {
  margin: 10px 0 14px;
}
.encounter-art {
  margin: 10px 0 14px;
}
.modal-choice small,
.modal-inline-actions small,
.wd-section-body > .btn small {
  display: block;
  margin-top: 4px;
}
</style>
