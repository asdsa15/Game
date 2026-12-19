<script setup lang="ts">
/**
 * 奇遇与事件弹窗（v1.2 B1）：四个叙事块统一收敛到 `StoryCard`，
 * 保留 `encounter-open-save` / 标题 / 插画 alt / 选项文案等既有语义以兼容 e2e。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { readOnlyClues, toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { useModals } from '../../stores/modals';
import { transmissionSceneKey } from '../../scene-assets';
import { buildEncounterModel, makeModalWorldAction, type ModalAction } from '../modal-model';
import { runModalAction } from './useModalActions';
import StoryCard from '../story/StoryCard.vue';
import { calendarTextOf, type StoryCardModel, type StoryOption } from '../story/story-card';

const game = useGame();
const modals = useModals();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildEncounterModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const clues = computed(() => readOnlyClues(legacy.value, CONTENT));
const calendarText = computed(() => calendarTextOf(game.state?.meta));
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

function run(action: ModalAction | null): void {
  runModalAction(action);
}

function optionOf(
  action: ModalAction | null,
  id: string,
  label: string,
  effect?: string,
): StoryOption {
  return {
    id,
    label,
    effect,
    disabled: !action || !!action.disabledReason,
    disabledReason: action?.disabledReason ?? (!action ? '未知动作，暂不可用' : undefined),
  };
}

const transmissionModel = computed<StoryCardModel | null>(() => {
  const tx = transmission.value;
  if (!tx || !transmissionScene.value) return null;
  const options = transmissionOptions.value.map((option) => ({
    ...optionOf(option.action, option.id, option.label, option.effect),
    hint: option.action.hint,
  }));
  return {
    id: `tx-${pendingTxId.value}`,
    eyebrow: '碑前传道',
    title: String(tx.name ?? '碑前传道'),
    calendar: calendarText.value,
    artKey: transmissionScene.value,
    artAlt: String(tx.name ?? '碑前传道'),
    prose: typeof tx.verse === 'string' ? tx.verse : '',
    poem: typeof tx.poem === 'string' ? tx.poem : '',
    verdict: typeof tx.hint === 'string' ? tx.hint : '',
    options,
    wide: true,
    testId: 'encounter-transmission-card',
  };
});

const pendingModel = computed<StoryCardModel | null>(() => {
  if (!model.value.pending) return null;
  const options = model.value.options.map((option) => ({
    ...optionOf(option.action, option.id, option.label, option.effect),
    hint: option.action?.hint,
  }));
  return {
    id: `enc-${model.value.title}`,
    eyebrow: '奇遇',
    title: model.value.title,
    calendar: calendarText.value,
    artKey: model.value.encounterArt,
    artAlt: model.value.title,
    prose: model.value.description,
    poem: model.value.poem,
    clues: clues.value,
    options,
    wide: true,
    testId: 'encounter-pending-card',
  };
});

const vengeanceModel = computed<StoryCardModel | null>(() => {
  if (!model.value.vengeance) return null;
  const options = model.value.vengeanceActions.map((action, index) =>
    optionOf(action, `veng-${index}`, action.label),
  );
  return {
    id: 'enc-vengeance',
    eyebrow: '旧怨',
    title: `${model.value.vengeanceSource}寻上门来`,
    calendar: calendarText.value,
    artKey: model.value.vengeanceArt,
    artAlt: `${model.value.vengeanceSource}寻仇`,
    prose: '一战可雪旧恨，也可破财平息；取舍在你。',
    options,
    wide: true,
    testId: 'encounter-vengeance-card',
  };
});

const eventModel = computed<StoryCardModel | null>(() => {
  if (!model.value.eventTitle && !model.value.eventDescription) return null;
  const action = model.value.eventAction;
  const options: StoryOption[] = action ? [optionOf(action, 'event', action.label, undefined)] : [];
  return {
    id: `event-${model.value.eventTitle}`,
    eyebrow: '事件',
    title: model.value.eventTitle || '途中遇事',
    calendar: calendarText.value,
    artKey: model.value.eventArt,
    artAlt: model.value.eventTitle,
    prose: model.value.eventDescription,
    clues: clues.value,
    options,
    testId: 'encounter-event-card',
  };
});

function onTransmissionSelect(id: string): void {
  run(transmissionOptions.value.find((option) => option.id === id)?.action ?? null);
}
function onPendingSelect(id: string): void {
  run(model.value.options.find((option) => option.id === id)?.action ?? null);
}
function onVengeanceSelect(id: string): void {
  const index = Number(id.replace('veng-', ''));
  run(model.value.vengeanceActions[index] ?? null);
}
function onEventSelect(): void {
  run(model.value.eventAction);
}
</script>

<template>
  <section class="encounter-modal modal-panel" aria-label="奇遇与事件">
    <template v-if="hasContent">
      <StoryCard
        v-if="transmissionModel"
        :model="transmissionModel"
        :can-act="canAct"
        @select="onTransmissionSelect"
      >
        <template #head-extra>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </template>
      </StoryCard>

      <StoryCard
        v-if="pendingModel"
        :model="pendingModel"
        :can-act="canAct"
        @select="onPendingSelect"
      >
        <template #head-extra>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </template>
      </StoryCard>

      <StoryCard
        v-if="vengeanceModel"
        :model="vengeanceModel"
        :can-act="canAct"
        @select="onVengeanceSelect"
      >
        <template #head-extra>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </template>
      </StoryCard>

      <StoryCard v-if="eventModel" :model="eventModel" :can-act="canAct" @select="onEventSelect">
        <template #head-extra>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </template>
      </StoryCard>

      <footer class="enc-meta-bar">
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">
          {{ game.notice }}
        </p>
        <p v-if="model.unknownAction" class="modal-message error" role="alert">
          未知事件动作「{{ model.unknownAction }}」已降级，不会发送给 core。
        </p>
        <p class="enc-meta-note">机缘与旧怨只通过已登记的世界动作处理。</p>
      </footer>
    </template>
    <p v-else class="empty">此刻风平浪静，没有待处理的奇遇或事件。</p>
  </section>
</template>

<style scoped>
.encounter-modal {
  display: grid;
  gap: 14px;
}
.enc-save-btn {
  border-color: var(--gold-dim);
  color: var(--gold);
}
.enc-meta-bar {
  max-width: 700px;
  width: 100%;
  margin: 0 auto;
  padding: 8px 12px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 60%, transparent);
}
.enc-meta-note {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
</style>
