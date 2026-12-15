<script setup lang="ts">
/**
 * 多幕事件链卡片（Feat-5B）：只读 core 的 `eventChainView`，动作全部走 `do_chain`。
 * 四幕：引子 → 追踪 → 斗法 → 收束；卡片只负责把当前幕和可选动作摆出来。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { eventChainView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const view = computed(() => eventChainView(legacy.value, CONTENT));
const canAct = computed(
  () => game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes('do_chain'),
);
const step = computed(() => view.value?.stepRow ?? null);

function run(action: string, arg?: string): void {
  if (!canAct.value) return;
  game.dispatch('world-action', {
    name: 'do_chain',
    args: arg === undefined ? [action] : [action, arg],
  });
}
</script>

<template>
  <section v-if="view && (!view.done || view.active)" class="event-chain" aria-label="因果链">
    <header class="ec-head">
      <div>
        <span class="eyebrow">因果 · 多幕</span>
        <h3>{{ view.title }}</h3>
      </div>
      <span v-if="view.active" class="ec-progress" data-testid="chain-progress">
        第 {{ view.step }} / {{ view.stepsTotal }} 幕
      </span>
    </header>

    <template v-if="view.active && step">
      <b class="ec-step">{{ step.title }}</b>
      <p class="ec-text">{{ step.text }}</p>
      <p v-if="step.hint" class="ec-hint">{{ step.hint }}</p>
      <div class="ec-actions">
        <button
          v-if="view.step < 3"
          type="button"
          class="btn sm"
          data-testid="chain-advance"
          :disabled="!canAct"
          @click="run('advance')"
        >
          {{ step.action }}
        </button>
        <button
          v-else-if="view.step === 3"
          type="button"
          class="btn sm"
          data-testid="chain-fight"
          :disabled="!canAct"
          @click="run('fight')"
        >
          {{ step.action }}
        </button>
        <template v-else>
          <button
            v-for="choice in step.choices ?? []"
            :key="choice.id"
            type="button"
            class="btn sm"
            :data-testid="`chain-choice-${choice.id}`"
            :title="choice.hint"
            :disabled="!canAct"
            @click="run('choose', choice.id)"
          >
            {{ choice.label }}
          </button>
        </template>
        <button
          type="button"
          class="btn ghost sm"
          data-testid="chain-abandon"
          :disabled="!canAct"
          @click="run('abandon')"
        >
          暂且放下
        </button>
      </div>
    </template>

    <template v-else-if="view.done">
      <p class="ec-text">{{ view.doneText }}</p>
    </template>

    <template v-else>
      <div class="ec-idle-row">
        <div class="ec-idle-copy">
          <p class="ec-text">{{ view.intro }}</p>
          <p class="ec-hint">一段跨旬的因果正等人接住；每一步都会留下纪事。</p>
        </div>
        <button
          type="button"
          class="btn sm ec-start-btn"
          data-testid="chain-start"
          :disabled="!canAct"
          @click="run('start', view.id)"
        >
          循因果而行
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.event-chain {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 9px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 36%, var(--edge-faint));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--gold) 8%, var(--panel-surface));
}
.ec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ec-head > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
}
.ec-head h3 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 1.5px;
}
.ec-idle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.ec-idle-copy {
  min-width: 0;
}
.ec-start-btn {
  flex: none;
  border-radius: 999px;
  white-space: nowrap;
}
.ec-progress {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 999px;
  color: var(--jade);
  font-size: 11px;
  white-space: nowrap;
}
.ec-step {
  color: var(--gold);
  font-family: var(--font-title);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 1px;
}
.ec-text {
  margin: 0;
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1.5;
}
.ec-hint {
  margin: 1px 0 0;
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
@media (max-width: 520px) {
  .ec-idle-row {
    flex-direction: column;
    align-items: stretch;
  }
}
.ec-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
</style>
