<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { useModals } from '../../stores/modals';
import { transmissionSceneKey } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';
import { buildEncounterModel, makeModalWorldAction } from '../modal-model';
import { runModalAction } from './useModalActions';

const game = useGame();
const modals = useModals();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildEncounterModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const MONTHS = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
];
const calendarText = computed(() => {
  const m = game.state?.meta;
  if (!m) return '';
  return `${m.year}年 · ${MONTHS[m.month - 1] ?? m.month}${['上旬', '中旬', '下旬'][m.xun] ?? ''}`;
});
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
    <template v-if="hasContent">
      <article v-if="transmission && transmissionScene" class="enc-card">
        <header class="enc-card-head">
          <div class="enc-head-left">
            <span v-if="calendarText" class="enc-cal">{{ calendarText }}</span>
            <span class="modal-eyebrow">碑前传道</span>
          </div>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </header>
        <h3 class="enc-title">{{ transmission.name }}</h3>
        <div class="enc-art-frame">
          <SceneImage :asset-key="transmissionScene" eager />
        </div>
        <p class="enc-prose">{{ transmission.verse }}</p>
        <blockquote v-if="transmission.poem" class="enc-poem">{{ transmission.poem }}</blockquote>
        <p v-if="transmission.hint" class="enc-verdict">{{ transmission.hint }}</p>
        <div v-if="transmissionOptions.length" class="enc-choices">
          <button
            v-for="option in transmissionOptions"
            :key="option.id"
            type="button"
            class="modal-choice enc-choice-btn"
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
      </article>

      <article v-if="model.pending" class="enc-card">
        <header class="enc-card-head">
          <div class="enc-head-left">
            <span v-if="calendarText" class="enc-cal">{{ calendarText }}</span>
            <span class="modal-eyebrow">奇遇</span>
          </div>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </header>
        <h3 class="enc-title">{{ model.title }}</h3>
        <div v-if="model.encounterArt" class="enc-art-frame">
          <SceneImage :asset-key="model.encounterArt" :alt="model.title" eager />
        </div>
        <p class="enc-prose">{{ model.description }}</p>
        <blockquote v-if="model.poem" class="enc-poem">{{ model.poem }}</blockquote>
        <div v-if="model.options.length" class="enc-choices">
          <button
            v-for="option in model.options"
            :key="option.id"
            type="button"
            class="modal-choice enc-choice-btn"
            :disabled="!canAct || !option.action || !!option.action?.disabledReason"
            :title="option.action?.disabledReason"
            @click="run(option.action)"
          >
            <b>{{ option.label }}</b>
            <span>{{ option.effect || (option.action ? '回应此缘' : '未知动作，暂不可用') }}</span>
            <small v-if="option.action?.disabledReason" class="wd-badge cinnabar">
              {{ option.action.disabledReason }}
            </small>
          </button>
        </div>
        <p v-else class="empty">此奇遇暂无可执行选项。</p>
      </article>

      <article v-if="model.vengeance" class="enc-card">
        <header class="enc-card-head">
          <div class="enc-head-left">
            <span v-if="calendarText" class="enc-cal">{{ calendarText }}</span>
            <span class="modal-eyebrow">旧怨</span>
          </div>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </header>
        <h3 class="enc-title">{{ model.vengeanceSource }}寻上门来</h3>
        <div v-if="model.vengeanceArt" class="enc-art-frame">
          <SceneImage :asset-key="model.vengeanceArt" :alt="`${model.vengeanceSource}寻仇`" eager />
        </div>
        <p class="enc-prose">一战可雪旧恨，也可破财平息；取舍在你。</p>
        <div class="enc-choices">
          <button
            v-for="action in model.vengeanceActions"
            :key="action.command + action.args[0]"
            type="button"
            class="modal-choice enc-choice-btn"
            :disabled="!canAct || !!action.disabledReason"
            :title="action.disabledReason"
            @click="run(action)"
          >
            <b>{{ action.label }}</b>
            <small v-if="action.disabledReason" class="wd-badge cinnabar">
              {{ action.disabledReason }}
            </small>
          </button>
        </div>
      </article>

      <article v-if="model.eventTitle" class="enc-card">
        <header class="enc-card-head">
          <div class="enc-head-left">
            <span v-if="calendarText" class="enc-cal">{{ calendarText }}</span>
            <span class="modal-eyebrow">事件</span>
          </div>
          <button
            type="button"
            class="btn ghost sm enc-save-btn"
            data-testid="encounter-open-save"
            @click="modals.open('save')"
          >
            存档
          </button>
        </header>
        <h3 class="enc-title">{{ model.eventTitle }}</h3>
        <div v-if="model.eventArt" class="enc-art-frame">
          <SceneImage :asset-key="model.eventArt" :alt="model.eventTitle" eager />
        </div>
        <p v-if="model.eventDescription" class="enc-prose">{{ model.eventDescription }}</p>
        <div v-if="model.eventAction" class="enc-choices">
          <button
            type="button"
            class="modal-choice enc-choice-btn"
            :disabled="!canAct || !!model.eventAction.disabledReason"
            :title="model.eventAction.disabledReason"
            @click="run(model.eventAction)"
          >
            <b>{{ model.eventAction.label }}</b>
            <small v-if="model.eventAction.disabledReason" class="wd-badge cinnabar">
              {{ model.eventAction.disabledReason }}
            </small>
          </button>
        </div>
      </article>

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
.enc-card {
  display: grid;
  gap: 12px;
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 16px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: 0 6px 20px color-mix(in srgb, var(--ink) 7%, transparent);
}
.enc-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.enc-head-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.enc-cal {
  padding: 2px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 11.5px;
}
.enc-save-btn {
  border-color: var(--gold-dim);
  color: var(--gold);
}
.enc-title {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 3px;
}
.enc-art-frame {
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
}
.enc-art-frame :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.enc-art-frame :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.enc-prose {
  margin: 0;
  max-width: 62ch;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.85;
  text-indent: 2em;
}
.enc-poem {
  margin: 0;
  padding: 6px 12px;
  border-left: 2px solid var(--gold);
  background: color-mix(in srgb, var(--gold) 6%, transparent);
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 13.5px;
  line-height: 1.8;
  white-space: pre-line;
}
.enc-verdict {
  margin: 0;
  color: var(--gold);
  font-size: 12.5px;
  letter-spacing: 0.5px;
}
.enc-choices {
  display: grid;
  gap: 8px;
}
.enc-choice-btn {
  width: 100%;
  min-height: 44px;
  border-radius: var(--radius-soft);
}
.enc-choice-btn small {
  display: block;
  margin-top: 4px;
}
.enc-meta-bar {
  max-width: 680px;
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
