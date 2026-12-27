<script setup lang="ts">
/**
 * 故事引导线首屏卡（大改版 B1/B2/B7）。
 *
 * 只读 core `journeyView`（不写状态、不标准化状态），动作一律走 core 命令：
 * - 查看 / 收起 / 展开 / 继续 / 回响：纯客户端，不派发命令、不扣款；
 * - 应邀 `journey-start`：do_chain ['start', id]，只激活不扣款；
 * - 推进：do_chain ['advance']（首幕才垫付灵石，由 core 幂等守卫）；
 * - 迎战：do_chain ['fight']；抉择：do_chain ['choose', choiceId]；
 * - 暂且放下：二次确认后才 do_chain ['abandon']；这次不去：do_chain ['decline']。
 * 另给零扣款后仍想接起的玩家一条显式入口（journey-manual），不自动重邀、不猜旧结果。
 */
import { computed, nextTick, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { journeyView, signedAmount, type JourneyAction, type JourneyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { storyUi } from '../../stores/story';
import StoryCard from '../../components/story/StoryCard.vue';
import type { StoryCardModel, StoryOption } from '../../components/story/story-card';

const game = useGame();
const busy = ref(false);
const previewOpen = ref(false);
const pendingConfirm = ref(false);

const journey = computed<JourneyView | null>(() =>
  game.state
    ? journeyView(game.state, CONTENT, { resultDismissedSeq: storyUi.resultDismissedSeq.value })
    : null,
);

const collapsed = computed({
  get: () => storyUi.collapsed.value,
  set: (value: boolean) => {
    storyUi.collapsed.value = value;
  },
});

const hasEcho = computed(() => !!journey.value?.result && journey.value.stage !== 'result');

const showCard = computed(() => {
  const stage = journey.value?.stage;
  return stage === 'offer' || stage === 'active' || stage === 'result' || stage === 'legacy-done';
});

const manualVisible = computed(() => {
  const j = journey.value;
  if (!j) return false;
  return j.manual.length > 0 && j.stage !== 'active' && j.stage !== 'result';
});

const showManual = computed(() => manualVisible.value);

const hasAnyStory = computed(() => showCard.value || hasEcho.value || manualVisible.value);

const collapsedTitle = computed(() => {
  const j = journey.value;
  if (!j) return '';
  if (j.stage === 'active' && j.active) return `${j.active.title} · ${j.active.progressText}`;
  if (j.stage === 'result' && j.result) return `${j.result.title} · ${j.result.kindLabel}`;
  if (j.stage === 'offer' && j.offer) return `${j.offer.title} · 邀约`;
  if (j.legacyDone) return `${j.legacyDone.title} · ${j.legacyDone.label}`;
  return '手头还有几条线索';
});

const confirmText = computed(
  () => journey.value?.actions.find((item) => item.id === 'abandon')?.confirm?.text ?? '',
);

/** 选项模型：把 core 给的合法动作原样映射成 StoryCard 选项（不改判据、不造动作）。 */
function options(): StoryOption[] {
  const list = journey.value?.actions ?? [];
  return list.map((action: JourneyAction) => ({
    id: action.id,
    label: action.label,
    effect: action.detail || undefined,
    hint: action.detail || undefined,
    disabled: busy.value || !action.enabled,
    disabledReason: action.disabledReason,
    tone: action.tone === 'primary' ? 'primary' : 'ghost',
    testId: action.testId,
  }));
}

const offerModel = computed<StoryCardModel | null>(() => {
  const j = journey.value;
  const offer = j?.offer;
  if (!j || !offer) return null;
  return {
    id: `journey-offer-${offer.id}`,
    eyebrow: `故事引导 · ${offer.volume || '开篇'} · 邀约`,
    title: offer.title,
    summary: offer.teaserTitle && offer.teaserTitle !== offer.title ? offer.teaserTitle : undefined,
    prose: offer.teaserText || offer.intro,
    note: offer.retreatText,
    options: options(),
    testId: 'chain-story-card',
  };
});

const activeModel = computed<StoryCardModel | null>(() => {
  const j = journey.value;
  const active = j?.active;
  if (!j || !active) return null;
  return {
    id: `journey-active-${active.id}-${active.step}`,
    eyebrow: `故事引导 · ${j.volume || '卷'} · ${active.stepLabel}`,
    title: active.title,
    prose: active.body,
    note: active.hint || undefined,
    options: options(),
    testId: 'chain-story-card',
  };
});

const grossKeys = computed(() => {
  const r = journey.value?.result;
  if (!r) return [] as ('stones' | 'merit' | 'karma' | 'insightXp')[];
  const keys: ('stones' | 'merit' | 'karma' | 'insightXp')[] = ['stones', 'merit', 'karma'];
  if (Math.round(Number(r.gross.insightXp ?? 0)) !== 0) keys.push('insightXp');
  return keys;
});

const netKeys = computed(() => {
  const r = journey.value?.result;
  if (!r) return [] as ('stones' | 'merit' | 'karma' | 'insightXp')[];
  const keys: ('stones' | 'merit' | 'karma' | 'insightXp')[] = ['stones', 'merit', 'karma'];
  if (Math.round(Number(r.net.insightXp ?? 0)) !== 0) keys.push('insightXp');
  return keys;
});

const KEY_LABELS: Record<string, string> = {
  stones: '灵石',
  merit: '功德',
  karma: '业力',
  insightXp: '悟道',
};

function keyLabel(key: string): string {
  return KEY_LABELS[key] ?? key;
}

function deltaText(value: unknown): string {
  return signedAmount(Number(value ?? 0));
}

function reopenResult(): void {
  storyUi.resultDismissedSeq.value = null;
  previewOpen.value = false;
  pendingConfirm.value = false;
}

function runCommand(command: JourneyAction['command']): boolean {
  if (busy.value || !command) return false;
  busy.value = true;
  let ok = false;
  try {
    if (command.name === 'world-action') {
      ok = game.dispatch('world-action', command.args as never);
    } else if (command.name === 'start-combat') {
      ok = game.dispatch('start-combat', command.args as never);
    }
  } finally {
    void nextTick(() => {
      busy.value = false;
    });
  }
  return ok;
}

function onSelect(optionId: string): void {
  const j = journey.value;
  if (!j || busy.value) return;
  const action = j.actions.find((item) => item.id === optionId);
  if (!action) return;
  if (action.client === 'preview') {
    previewOpen.value = !previewOpen.value;
    return;
  }
  if (action.client === 'continue') {
    storyUi.resultDismissedSeq.value = j.result?.seq ?? null;
    previewOpen.value = false;
    pendingConfirm.value = false;
    return;
  }
  if (action.id === 'abandon' && action.confirm && !pendingConfirm.value) {
    pendingConfirm.value = true;
    return;
  }
  if (action.id === 'decline') pendingConfirm.value = false;
  runCommand(action.command);
}

function confirmAbandon(): void {
  pendingConfirm.value = false;
  runCommand({
    name: 'world-action',
    args: { name: 'do_chain', args: ['abandon'] },
  });
}

function startManual(id: string): void {
  runCommand({
    name: 'world-action',
    args: { name: 'do_chain', args: ['start', id] },
  });
}

watch(
  () => [journey.value?.stage, journey.value?.rowId, journey.value?.active?.step] as const,
  () => {
    previewOpen.value = false;
    pendingConfirm.value = false;
  },
);
</script>

<template>
  <template v-if="journey && hasAnyStory">
    <section v-if="collapsed" class="journey-collapsed" data-testid="journey-collapsed">
      <div class="jc-collapsed-copy">
        <span class="jc-kicker">故事引导 · 已收起</span>
        <b>{{ collapsedTitle }}</b>
      </div>
      <div class="jc-collapsed-actions">
        <button
          v-if="hasEcho"
          type="button"
          class="btn jc-mini"
          data-testid="journey-echo"
          @click="reopenResult"
        >
          回看回响
        </button>
        <button
          type="button"
          class="btn jc-mini"
          data-testid="journey-unfold"
          @click="collapsed = false"
        >
          展开
        </button>
      </div>
    </section>

    <template v-else>
      <section
        v-if="showCard && journey"
        class="journey-card"
        data-testid="journey-card"
        :data-stage="journey.stage"
        :data-chain-id="journey.rowId"
      >
        <header class="jc-head">
          <div class="jc-head-meta">
            <span class="jc-kicker">故事引导</span>
            <span v-if="journey.volume" class="jc-volume">{{ journey.volume }}</span>
          </div>
          <div class="jc-head-actions">
            <button
              v-if="hasEcho"
              type="button"
              class="btn jc-mini"
              data-testid="journey-echo"
              @click="reopenResult"
            >
              回看回响
            </button>
            <button
              type="button"
              class="jc-fold"
              data-testid="journey-fold"
              aria-label="收起故事引导"
              @click="collapsed = true"
            >
              收起
            </button>
          </div>
        </header>

        <!-- 旧档只有已了记录：只转述内容表的“走到了头”，不猜结果、不标数值 -->
        <section
          v-if="journey.legacyDone && journey.stage !== 'offer'"
          class="jc-legacy"
          data-testid="journey-legacy-done"
          :data-chain-id="journey.legacyDone.id"
        >
          <span class="jc-kind">{{ journey.legacyDone.label }}</span>
          <b>{{ journey.legacyDone.title }}</b>
          <p v-if="journey.legacyDone.text">{{ journey.legacyDone.text }}</p>
        </section>

        <!-- 受邀：主场景故事为第一焦点（主操作 + 至多两个备选 + 不显眼修行入口） -->
        <template v-if="journey.stage === 'offer' && journey.offer && offerModel">
          <StoryCard :model="offerModel" :can-act="true" @select="onSelect" />
          <div class="jc-meta">
            <p class="jc-cost" data-testid="journey-cost">{{ journey.cost.text }}</p>
            <p class="jc-retreat" data-testid="journey-retreat">{{ journey.offer.retreatText }}</p>
            <p
              v-for="blocker in journey.blockers"
              :key="blocker.id"
              class="jc-blocker"
              data-testid="journey-blocker"
            >
              <b>{{ blocker.label }}：</b>{{ blocker.text }}。{{ blocker.hint }}
            </p>
          </div>
          <div v-if="previewOpen" class="jc-preview" data-testid="journey-preview-panel">
            <p v-if="journey.offer.intro" class="jc-preview-intro">{{ journey.offer.intro }}</p>
            <ol class="jc-steps">
              <li v-for="step in journey.offer.steps" :key="step.step" class="jc-step">
                <b>第 {{ step.step }} 幕 · {{ step.title }}</b>
                <span>{{ step.text }}</span>
                <small>此幕动作：{{ step.action }}</small>
              </li>
            </ol>
            <p data-testid="journey-deposit-note">{{ journey.cost.note }}</p>
            <p v-if="journey.offer.earnHint" data-testid="journey-earn-hint">
              {{ journey.offer.earnHint }}
            </p>
          </div>
        </template>

        <!-- 当前幕：目标 / 真实代价 / 退路 / 风险与回响 -->
        <template v-else-if="journey.stage === 'active' && journey.active && activeModel">
          <StoryCard :model="activeModel" :can-act="true" @select="onSelect">
            <template #head-extra>
              <span class="jc-progress" data-testid="chain-progress">
                {{ journey.active.progressText }}
              </span>
            </template>
          </StoryCard>
          <div class="jc-meta">
            <p class="jc-objective" data-testid="journey-objective">
              眼下目标：{{ journey.active.objective }}
            </p>
            <p class="jc-cost" data-testid="journey-cost">{{ journey.cost.text }}</p>
            <p class="jc-deposit" data-testid="journey-deposit-note">{{ journey.cost.note }}</p>
            <p class="jc-retreat" data-testid="journey-retreat">
              {{ journey.retreat.text }}（{{ journey.retreat.depositNote }}）
            </p>
            <p
              v-for="blocker in journey.blockers"
              :key="blocker.id"
              class="jc-blocker"
              data-testid="journey-blocker"
            >
              <b>{{ blocker.label }}：</b>{{ blocker.text }}。{{ blocker.hint }}
            </p>
          </div>

          <div v-if="journey.active.fleeText" class="jc-flee" data-testid="chain-flee-echo">
            {{ journey.active.fleeText }}
          </div>

          <div v-if="journey.risk" class="jc-risk" data-testid="journey-risk">
            <p class="jc-risk-head">
              <span class="wd-badge cinnabar">护道风险</span>
              <b>{{ journey.risk.foe.name }}</b>
              <span>气势 {{ journey.risk.foe.power }} · 气血 {{ journey.risk.foe.hp }}</span>
            </p>
            <p v-if="journey.risk.hint" class="jc-risk-hint">{{ journey.risk.hint }}</p>
            <p class="jc-risk-win">胜：{{ journey.risk.winText }}</p>
            <p class="jc-risk-lose">
              败：{{ journey.risk.loseText
              }}<template v-if="journey.cost.paid > 0">
                （已垫 {{ journey.cost.paid }} 灵石不退）</template
              >
            </p>
            <p v-if="journey.risk.fleeText" class="jc-risk-flee">退：{{ journey.risk.fleeText }}</p>
          </div>

          <div
            v-if="pendingConfirm"
            class="jc-confirm"
            data-testid="journey-abandon-confirm-box"
            role="alertdialog"
            aria-label="确认暂且放下"
          >
            <p>{{ confirmText }}</p>
            <div class="jc-confirm-actions">
              <button
                type="button"
                class="btn is-danger"
                data-testid="chain-abandon-confirm"
                :disabled="busy"
                @click="confirmAbandon"
              >
                确认放弃
              </button>
              <button
                type="button"
                class="btn"
                data-testid="journey-abandon-cancel"
                @click="pendingConfirm = false"
              >
                再想想
              </button>
            </div>
          </div>
        </template>

        <!-- 结果回响：实际数值净变（直接加减 / 已垫不退 / 整程净变），保留可见直至玩家继续 -->
        <template v-else-if="journey.stage === 'result' && journey.result">
          <section
            class="jc-result"
            data-testid="journey-result"
            :data-chain-id="journey.result.id"
            :data-kind="journey.result.kind"
            role="status"
          >
            <div class="jc-result-head">
              <span class="jc-kind">{{ journey.result.kindLabel }}</span>
              <h3 class="jc-result-title">{{ journey.result.title }}</h3>
            </div>
            <p v-if="journey.result.choiceLabel" class="jc-choice">
              你的抉择：{{ journey.result.choiceLabel }}
            </p>
            <p class="jc-result-text">{{ journey.result.text }}</p>

            <div class="jc-deltas" aria-label="本次抉择的直接加减">
              <span class="jc-deltas-label">本次增减</span>
              <span
                v-for="key in grossKeys"
                :key="key"
                class="jc-delta"
                :class="{ 'is-zero': Number(journey.result.gross[key] ?? 0) === 0 }"
                :data-testid="`journey-delta-${key}`"
                :data-value="String(Math.round(Number(journey.result.gross[key] ?? 0)))"
              >
                {{ keyLabel(key) }} {{ deltaText(journey.result.gross[key]) }}
              </span>
            </div>

            <p class="jc-deposit" data-testid="journey-deposit-note">
              {{ journey.result.deposit.summary
              }}<template v-if="journey.result.deposit.note">
                · {{ journey.result.deposit.note }}</template
              >
            </p>

            <div class="jc-deltas jc-net" aria-label="整程净变">
              <span class="jc-deltas-label">整程净变</span>
              <span
                v-for="key in netKeys"
                :key="key"
                class="jc-delta"
                :class="{ 'is-zero': Number(journey.result.net[key] ?? 0) === 0 }"
                :data-testid="`journey-net-${key}`"
                :data-value="String(Math.round(Number(journey.result.net[key] ?? 0)))"
              >
                {{ keyLabel(key) }} {{ deltaText(journey.result.net[key]) }}
              </span>
            </div>

            <p v-if="journey.result.note" class="jc-note">{{ journey.result.note }}</p>

            <!-- 本次抉择带来的后续承诺：只渲染 core storyFollowUps 判定仍有效的真实项。 -->
            <div
              v-if="journey.result.followUps.length"
              class="jc-followups"
              data-testid="journey-result-followups"
            >
              <span class="jc-followups-label">后续承诺</span>
              <ul class="jc-followup-list">
                <li
                  v-for="item in journey.result.followUps"
                  :key="item.commitmentId"
                  class="jc-followup"
                  data-testid="journey-followup"
                  :data-kind="item.kind"
                >
                  {{ item.text }}
                </li>
              </ul>
            </div>
          </section>
          <div class="jc-result-actions">
            <button
              type="button"
              class="btn is-primary jc-continue"
              data-testid="journey-continue"
              @click="onSelect('continue')"
            >
              继续行事
            </button>
          </div>
        </template>
      </section>

      <!-- 显式重开入口：不自动重邀，玩家亲手点才激活；被婉拒/放下/败北的链也列在这里 -->
      <section
        v-if="showManual && journey && journey.manual.length"
        class="journey-manual"
        data-testid="journey-manual"
      >
        <p class="jc-manual-title">手头还有别的线索 · 想接再点</p>
        <div class="jc-manual-list">
          <button
            v-for="item in journey.manual"
            :key="item.id"
            type="button"
            class="btn jc-manual-btn"
            :data-testid="item.testId"
            :disabled="busy || !item.eligible"
            :title="item.costText"
            @click="startManual(item.id)"
          >
            <b>{{ item.label }} · {{ item.title }}</b>
            <small>{{ item.eligible ? item.costText : `暂不够：${item.costText}` }}</small>
          </button>
        </div>
      </section>
    </template>
  </template>
</template>

<style scoped>
.journey-card {
  display: grid;
  gap: 10px;
  padding: 12px 13px;
  border: 1px solid color-mix(in srgb, var(--gold) 42%, var(--edge));
  border-radius: var(--radius-card);
  background:
    radial-gradient(
      120% 90% at 100% 0%,
      color-mix(in srgb, var(--gold) 12%, transparent),
      transparent 58%
    ),
    var(--panel-surface);
  box-shadow: 0 6px 20px color-mix(in srgb, var(--ink) 7%, transparent);
}
.jc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.jc-head-meta,
.jc-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.jc-kicker {
  color: var(--gold);
  font-size: 11.5px;
  letter-spacing: 1.5px;
}
.jc-volume {
  padding: 1px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 11px;
}
.jc-fold,
.jc-mini {
  padding: 2px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.jc-fold:hover,
.jc-mini:hover {
  border-color: var(--gold);
  color: var(--strong);
}
.jc-progress {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--jade) 45%, transparent);
  border-radius: 999px;
  color: var(--jade);
  font-size: 11px;
  white-space: nowrap;
}
.jc-meta {
  display: grid;
  gap: 5px;
  padding: 9px 11px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 72%, transparent);
  font-size: 12.5px;
  line-height: 1.65;
}
.jc-meta p {
  margin: 0;
}
.jc-objective {
  color: var(--strong);
  font-weight: 600;
}
.jc-cost {
  color: var(--ink);
}
.jc-retreat,
.jc-deposit {
  color: var(--muted);
}
.jc-blocker {
  color: var(--cinnabar, #a33);
}
.jc-preview {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px dashed color-mix(in srgb, var(--gold) 45%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 5%, var(--panel-surface));
  font-size: 12.5px;
  line-height: 1.7;
}
.jc-preview p {
  margin: 0;
}
.jc-steps {
  display: grid;
  gap: 7px;
  margin: 4px 0;
  padding-left: 18px;
}
.jc-step {
  display: grid;
  gap: 2px;
}
.jc-step b {
  color: var(--strong);
}
.jc-step small {
  color: var(--muted);
}
.jc-flee {
  padding: 8px 11px;
  border-left: 2px solid var(--jade);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 8%, transparent);
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1.7;
}
.jc-risk {
  display: grid;
  gap: 4px;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--cinnabar, #a33) 34%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar, #a33) 5%, transparent);
  font-size: 12px;
  line-height: 1.65;
}
.jc-risk p {
  margin: 0;
}
.jc-risk-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  color: var(--strong);
}
.jc-risk-hint,
.jc-risk-flee {
  color: var(--muted);
}
.jc-confirm {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--cinnabar, #a33) 45%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar, #a33) 7%, var(--panel-surface));
  font-size: 12.5px;
  line-height: 1.7;
}
.jc-confirm p {
  margin: 0;
}
.jc-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.jc-legacy {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  font-size: 12.5px;
  line-height: 1.7;
}
.jc-legacy b {
  color: var(--strong);
  letter-spacing: 1px;
}
.jc-legacy p {
  margin: 0;
  color: var(--muted);
}
.jc-kind {
  justify-self: start;
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--gold) 16%, transparent);
  color: var(--gold);
  font-size: 11px;
  letter-spacing: 1px;
}
.jc-result {
  display: grid;
  gap: 8px;
}
.jc-result-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.jc-result-title {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 18px;
  letter-spacing: 2px;
}
.jc-choice,
.jc-result-text,
.jc-note {
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
}
.jc-choice {
  color: var(--strong);
}
.jc-result-text {
  color: var(--ink);
}
.jc-note {
  color: var(--muted);
}
.jc-followups {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--jade) 35%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--jade) 8%, var(--paper2));
}
.jc-followups-label {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 1px;
}
.jc-followup-list {
  display: grid;
  gap: 3px;
  margin: 0;
  padding-left: 16px;
  color: var(--strong);
  font-size: 13px;
  line-height: 1.8;
}
.jc-deltas {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  font-size: 12.5px;
}
.jc-deltas-label {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 1px;
}
.jc-delta {
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--strong);
  font-weight: 600;
}
.jc-delta.is-zero {
  color: var(--muted);
  font-weight: 400;
}
.jc-result-actions {
  display: flex;
  justify-content: flex-end;
}
.journey-collapsed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border: 1px dashed var(--edge);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 70%, transparent);
}
.jc-collapsed-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
  font-size: 12.5px;
  color: var(--strong);
}
.jc-collapsed-copy b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.jc-collapsed-actions {
  display: flex;
  flex: none;
  gap: 6px;
}
.journey-manual {
  display: grid;
  gap: 6px;
  padding: 9px 12px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 55%, transparent);
}
.jc-manual-title {
  margin: 0;
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 1px;
}
.jc-manual-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.jc-manual-btn {
  display: grid;
  justify-items: start;
  gap: 1px;
  padding: 5px 10px;
  font-size: 12px;
  text-align: left;
}
.jc-manual-btn small {
  color: var(--muted);
  font-size: 11px;
}
/* 不显眼的修行入口：排在受邀卡最末，弱化边框，但仍是可点的次级按钮 */
.journey-card :deep(.story-card__option[data-testid='journey-practice']) {
  border-style: dashed;
  background: transparent;
  color: var(--muted);
  min-height: 36px;
}
@media (max-width: 520px) {
  .journey-card {
    padding: 10px;
  }
  .jc-manual-list {
    display: grid;
  }
}
@media (prefers-reduced-motion: reduce) {
  .jc-fold,
  .jc-mini {
    transition: none;
  }
}
</style>
