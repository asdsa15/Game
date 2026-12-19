<script setup lang="ts">
/**
 * 多幕事件链卡片（Feat-5B / v1.2 B1）：只读 core 的 `eventChainView`，动作全部走 `do_chain`。
 * 四幕：引子 → 追踪 → 斗法 → 收束；渲染统一收敛到 `StoryCard`，保留 `chain-*` 稳定 testid。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { eventChainView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import StoryCard from './story/StoryCard.vue';
import type { StoryCardModel, StoryOption } from './story/story-card';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const view = computed(() => eventChainView(legacy.value, CONTENT));
const canAct = computed(
  () => game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes('do_chain'),
);
const step = computed(() => view.value?.stepRow ?? null);

const model = computed<StoryCardModel | null>(() => {
  const current = view.value;
  if (!current) return null;
  if (current.active && step.value) {
    const options: StoryOption[] = [];
    if (current.step < 3) {
      options.push({
        id: 'advance',
        label: step.value.action,
        effect: `第 ${current.step} / ${current.stepsTotal} 幕`,
        tone: 'primary',
        testId: 'chain-advance',
      });
    } else if (current.step === 3) {
      options.push({
        id: 'fight',
        label: step.value.action,
        tone: 'primary',
        testId: 'chain-fight',
      });
    } else {
      for (const choice of step.value.choices ?? []) {
        options.push({
          id: `choose:${choice.id}`,
          label: choice.label,
          hint: choice.hint,
          testId: `chain-choice-${choice.id}`,
        });
      }
    }
    options.push({
      id: 'abandon',
      label: '暂且放下',
      tone: 'ghost',
      testId: 'chain-abandon',
    });
    return {
      id: `chain-${current.id}-${current.step}`,
      eyebrow: `因果 · 多幕 · ${step.value.title}`,
      title: current.title,
      prose: step.value.text,
      note: step.value.hint || undefined,
      options,
      testId: 'chain-story-card',
    };
  }
  if (current.done) {
    return {
      id: `chain-${current.id}-done`,
      eyebrow: '因果 · 多幕',
      title: current.title,
      result: { title: '因果已了', text: current.doneText },
      testId: 'chain-story-card',
    };
  }
  return {
    id: `chain-${current.id}-idle`,
    eyebrow: '因果 · 多幕',
    title: current.title,
    prose: current.intro,
    note: '一段跨旬的因果正等人接住；每一步都会留下纪事。',
    options: [{ id: 'start', label: '循因果而行', tone: 'primary', testId: 'chain-start' }],
    testId: 'chain-story-card',
  };
});

function run(action: string, arg?: string): void {
  if (!canAct.value) return;
  game.dispatch('world-action', {
    name: 'do_chain',
    args: arg === undefined ? [action] : [action, arg],
  });
}

function onSelect(optionId: string): void {
  if (optionId.startsWith('choose:')) {
    run('choose', optionId.slice('choose:'.length));
    return;
  }
  if (optionId === 'start') {
    run('start', view.value?.id);
    return;
  }
  run(optionId);
}
</script>

<template>
  <section
    v-if="view && model && (!view.done || view.active)"
    class="event-chain"
    aria-label="因果链"
  >
    <StoryCard :model="model" :can-act="canAct" @select="onSelect">
      <template v-if="view.active" #head-extra>
        <span class="ec-progress" data-testid="chain-progress">
          第 {{ view.step }} / {{ view.stepsTotal }} 幕
        </span>
      </template>
    </StoryCard>
  </section>
</template>

<style scoped>
.event-chain {
  display: grid;
  gap: 4px;
  margin: 0;
}
.ec-progress {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 999px;
  color: var(--jade);
  font-size: 11px;
  white-space: nowrap;
}
</style>
