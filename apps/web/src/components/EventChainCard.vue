<script setup lang="ts">
/**
 * 多幕事件链卡片（Feat-5B / 大改版 B1–B2 & B7）：
 * - 只读 core 的 `eventChainView` 与 `eventChainCatalog`，动作全部走 `do_chain`。
 * - 收起（collapse）只改本地展开态，绝不发送 `abandon`。
 * - 真正放弃前内联展示已付成本并二次确认。
 * - 支持「简读 / 完整」切换与本次收束回响卡（仅基于本次会话真实选择，不反猜旧档）。
 */
import { computed, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  eventChainCatalog,
  eventChainView,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';
import StoryCard from './story/StoryCard.vue';
import type { StoryCardModel, StoryOption } from './story/story-card';

interface SessionOutcome {
  chainId: string;
  title: string;
  choiceLabel: string;
  summary: string;
  doneText: string;
}

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const selectedId = ref<string | undefined>(undefined);
const collapsed = ref(false);
const browseOpen = ref(false);
const confirmAbandon = ref(false);
const concise = ref(false);
const lastOutcome = ref<SessionOutcome | null>(null);

const catalog = computed(() => eventChainCatalog(legacy.value, CONTENT));
const view = computed(() => eventChainView(legacy.value, CONTENT, selectedId.value));
const canAct = computed(
  () => game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes('do_chain'),
);
const step = computed(() => view.value?.stepRow ?? null);
const currentStones = computed(() => {
  const raw = Number(legacy.value.stones);
  return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
});

watch(
  () => [view.value?.id, view.value?.active, view.value?.step] as const,
  () => {
    confirmAbandon.value = false;
    if (view.value?.active && view.value.step === 4) {
      collapsed.value = false;
    }
  },
);

const model = computed<StoryCardModel | null>(() => {
  const current = view.value;
  if (!current) return null;
  if (current.active && step.value) {
    const options: StoryOption[] = [];
    let note = step.value.hint || undefined;
    if (current.step < 3) {
      const stepCost = Math.max(0, Number(step.value.cost?.stones ?? 0));
      const short = stepCost > 0 && currentStones.value < stepCost;
      if (current.step === 1 && stepCost > 0) {
        note = short
          ? `灵石不足：需垫付 ${stepCost} 石（现 ${currentStones.value} 石）。可先收起筹钱或改走零垫资线索。`
          : `需垫付 ${stepCost} 灵石（现 ${currentStones.value} → 垫后 ${currentStones.value - stepCost}）；放弃不会自动退回。`;
      } else if (current.sunkStones > 0) {
        note = `已垫付 ${current.sunkStones} 灵石。${step.value.hint ?? ''}`.trim();
      }
      options.push({
        id: 'advance',
        label: step.value.action,
        effect: stepCost > 0 ? `垫 ${stepCost} 石` : `第 ${current.step} / ${current.stepsTotal} 幕`,
        tone: 'primary',
        disabled: short,
        testId: 'chain-advance',
      });
    } else if (current.step === 3) {
      const foeName = step.value.foe?.name ?? '敌手';
      note = `实战风险：击败「${foeName}」才能继续，失手可能重伤或濒死。可先去演武试手。`;
      options.push({
        id: 'fight',
        label: step.value.action,
        effect: '实战',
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
      id: 'collapse',
      label: '收起稍后再看',
      tone: 'ghost',
      testId: 'chain-collapse',
    });
    return {
      id: `chain-${current.id}-${current.step}`,
      eyebrow: `因果 · 第 ${current.step}/${current.stepsTotal} 幕 · ${step.value.title}`,
      title: current.title,
      prose: concise.value ? undefined : step.value.text,
      note,
      options,
      testId: 'chain-story-card',
    };
  }
  if (current.done) {
    return {
      id: `chain-${current.id}-done`,
      eyebrow: '因果 · 已了结',
      title: current.title,
      result: { title: '因果已了', text: current.doneText },
      testId: 'chain-story-card',
    };
  }
  const entryCost = current.entryCostStones;
  const idleNote =
    entryCost > 0
      ? `跟进不扣钱；第一幕才垫付 ${entryCost} 灵石（现 ${currentStones.value} 石）。同一时间只能追踪一桩因果。`
      : '零垫资线索，可随时收起；同一时间只能追踪一桩因果。';
  return {
    id: `chain-${current.id}-idle`,
    eyebrow: current.recommended ? '开篇推荐 · 因果' : '因果 · 待接',
    title: current.title,
    prose: concise.value ? undefined : current.intro,
    note: idleNote,
    options: [
      {
        id: 'start',
        label: '查看并跟进',
        effect: entryCost > 0 ? `首幕 ${entryCost} 石` : '零垫资',
        tone: 'primary',
        testId: 'chain-start',
      },
      {
        id: 'browse',
        label: browseOpen.value ? '收起篇目' : '换一篇',
        tone: 'ghost',
        testId: 'chain-browse-toggle',
      },
      {
        id: 'collapse',
        label: '暂不参与',
        tone: 'ghost',
        testId: 'chain-collapse',
      },
    ],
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

function formatChoiceSummary(choice: {
  stones?: number;
  merit?: number;
  karma?: number;
  insightXp?: number;
}): string {
  const parts: string[] = [];
  if (choice.stones) parts.push(`灵石 ${choice.stones > 0 ? '+' : ''}${choice.stones}`);
  if (choice.merit) parts.push(`功德 ${choice.merit > 0 ? '+' : ''}${choice.merit}`);
  if (choice.karma) parts.push(`业力 ${choice.karma > 0 ? '+' : ''}${choice.karma}`);
  if (choice.insightXp) parts.push(`悟性经验 +${choice.insightXp}`);
  return parts.join(' · ') || '已记入本局因果';
}

function onSelect(optionId: string): void {
  if (optionId === 'collapse') {
    collapsed.value = true;
    browseOpen.value = false;
    confirmAbandon.value = false;
    return;
  }
  if (optionId === 'browse') {
    browseOpen.value = !browseOpen.value;
    return;
  }
  if (optionId.startsWith('choose:')) {
    const choiceId = optionId.slice('choose:'.length);
    const current = view.value;
    const choice = current?.stepRow?.choices?.find((item) => item.id === choiceId);
    const prevDoneCount = Array.isArray(legacy.value.flags && (legacy.value.flags as Record<string, unknown>).eventChainDone)
      ? ((legacy.value.flags as Record<string, unknown>).eventChainDone as unknown[]).length
      : 0;
    run('choose', choiceId);
    const afterFlags = (game.state ? (toLegacyView(game.state).flags as Record<string, unknown>) : {}) ?? {};
    const afterDone = Array.isArray(afterFlags.eventChainDone) ? afterFlags.eventChainDone : [];
    if (current && choice && afterDone.length > prevDoneCount) {
      lastOutcome.value = {
        chainId: current.id,
        title: current.title,
        choiceLabel: choice.label,
        summary: formatChoiceSummary(choice),
        doneText: current.doneText,
      };
    }
    return;
  }
  if (optionId === 'start') {
    lastOutcome.value = null;
    browseOpen.value = false;
    run('start', view.value?.id);
    return;
  }
  run(optionId);
}

function pickChain(id: string): void {
  lastOutcome.value = null;
  selectedId.value = id;
  browseOpen.value = false;
  collapsed.value = false;
}

function executeAbandon(): void {
  confirmAbandon.value = false;
  lastOutcome.value = null;
  run('abandon');
}
</script>

<template>
  <section
    v-if="lastOutcome"
    class="event-chain"
    aria-label="因果回响"
    data-testid="chain-outcome-echo"
  >
    <div class="ec-echo">
      <div class="ec-echo-head">
        <span class="ec-progress">回响 · {{ lastOutcome.title }}</span>
        <button
          type="button"
          class="btn ghost sm"
          data-testid="chain-outcome-dismiss"
          @click="lastOutcome = null"
        >
          查看下一篇
        </button>
      </div>
      <p class="ec-echo-title">
        你选择了「<strong>{{ lastOutcome.choiceLabel }}</strong>」
      </p>
      <p class="ec-echo-meta">{{ lastOutcome.summary }}</p>
      <p class="ec-echo-prose">{{ lastOutcome.doneText }}</p>
    </div>
  </section>

  <section
    v-else-if="view && model && (!view.done || view.active)"
    class="event-chain"
    aria-label="因果链"
  >
    <div v-if="collapsed" class="ec-collapsed" data-testid="chain-collapsed-bar">
      <span class="ec-collapsed-text">
        <b>{{ view.title }}</b>
        <small v-if="view.active">进行中 · 第 {{ view.step }} / {{ view.stepsTotal }} 幕</small>
        <small v-else>暂未接下 · 随时可看</small>
      </span>
      <button
        type="button"
        class="btn ghost sm"
        data-testid="chain-expand"
        @click="collapsed = false"
      >
        展开
      </button>
    </div>

    <template v-else>
      <StoryCard :model="model" :can-act="canAct" @select="onSelect">
        <template #head-extra>
          <div class="ec-head-tools">
            <button
              type="button"
              class="ec-concise-btn"
              data-testid="chain-concise-toggle"
              :aria-pressed="concise"
              @click="concise = !concise"
            >
              {{ concise ? '完整' : '简读' }}
            </button>
            <span v-if="view.active" class="ec-progress" data-testid="chain-progress">
              第 {{ view.step }} / {{ view.stepsTotal }} 幕
            </span>
          </div>
        </template>
      </StoryCard>

      <div v-if="view.active" class="ec-danger-row">
        <button
          v-if="!confirmAbandon"
          type="button"
          class="ec-abandon-link"
          data-testid="chain-abandon-open"
          :disabled="!canAct"
          @click="confirmAbandon = true"
        >
          放弃这趟差事
        </button>
        <div v-else class="ec-confirm" role="alert" data-testid="chain-abandon-confirm">
          <span>
            确认放弃「{{ view.title }}」？
            <strong v-if="view.sunkStones > 0">已垫付的 {{ view.sunkStones }} 灵石不会自动退回。</strong>
            <strong v-else>当前进度将被清空。</strong>
          </span>
          <div class="ec-confirm-actions">
            <button type="button" class="btn ghost sm" @click="confirmAbandon = false">
              继续保留
            </button>
            <button
              type="button"
              class="btn sm ec-confirm-danger"
              data-testid="chain-abandon"
              :disabled="!canAct"
              @click="executeAbandon"
            >
              确认放弃
            </button>
          </div>
        </div>
      </div>

      <div v-if="browseOpen && !view.active" class="ec-catalog" data-testid="chain-catalog">
        <button
          v-for="item in catalog"
          :key="item.id"
          type="button"
          class="ec-catalog-item"
          :class="{ on: item.id === view.id, done: item.done }"
          :disabled="item.done"
          :data-testid="`chain-pick-${item.id}`"
          @click="pickChain(item.id)"
        >
          <span class="ec-catalog-head">
            <b>{{ item.title }}</b>
            <small v-if="item.done">已了结</small>
            <small v-else-if="item.entryCostStones > 0">首幕 {{ item.entryCostStones }} 石</small>
            <small v-else>零垫资</small>
          </span>
          <span class="ec-catalog-intro">{{ item.intro }}</span>
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.event-chain {
  display: grid;
  gap: 6px;
  margin: 0;
}
.ec-head-tools {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ec-concise-btn {
  padding: 1px 7px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.ec-concise-btn:hover {
  border-color: var(--jade);
  color: var(--jade-deep);
}
.ec-progress {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 999px;
  color: var(--jade);
  font-size: 11px;
  white-space: nowrap;
}
.ec-echo {
  display: grid;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, var(--edge));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--jade) 7%, var(--panel-surface));
}
.ec-echo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ec-echo-title {
  margin: 0;
  color: var(--strong);
  font-size: 13.5px;
}
.ec-echo-meta {
  margin: 0;
  color: var(--jade-deep);
  font-size: 12px;
  font-weight: 600;
}
.ec-echo-prose {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.ec-collapsed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.ec-collapsed-text {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: 12.5px;
}
.ec-collapsed-text b {
  color: var(--jade-deep);
}
.ec-collapsed-text small {
  color: var(--muted);
  font-size: 11.5px;
}
.ec-danger-row {
  display: flex;
  justify-content: flex-end;
}
.ec-abandon-link {
  border: 0;
  padding: 2px 6px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  text-decoration: underline;
  cursor: pointer;
}
.ec-abandon-link:hover {
  color: var(--cinnabar);
}
.ec-confirm {
  display: grid;
  gap: 6px;
  width: 100%;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--cinnabar) 45%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar) 7%, var(--paper));
  font-size: 12px;
  color: var(--ink);
}
.ec-confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.ec-confirm-danger {
  border: 1px solid var(--cinnabar);
  background: var(--cinnabar);
  color: #fff;
}
.ec-catalog {
  display: grid;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.ec-catalog-item {
  display: grid;
  gap: 3px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.ec-catalog-item.on {
  border-color: var(--jade);
}
.ec-catalog-item.done {
  opacity: 0.58;
  cursor: default;
}
.ec-catalog-head {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
}
.ec-catalog-head b {
  color: var(--jade-deep);
}
.ec-catalog-head small {
  color: var(--muted);
}
.ec-catalog-intro {
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.45;
}
</style>
