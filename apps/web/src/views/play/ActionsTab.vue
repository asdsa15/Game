<script setup lang="ts">
/**
 * 行事页（从 PlayView.vue 拆出）。
 *
 * 桌面采用「左画右卷」单屏布局：左舱展示行事画境、修为圆环与舆图/奇遇入口；
 * 右舱聚合因果链、修炼卡与试炼/外出/尘世行动面板。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { journeyView } from '@wendao/core';
import EventChainCard from '../../components/EventChainCard.vue';
import BreakTrialPracticeCard from './BreakTrialPracticeCard.vue';
import CultivateCard from './CultivateCard.vue';
import EscortPracticeCard from './EscortPracticeCard.vue';
import JourneyCard from './JourneyCard.vue';
import SanctuaryStage from './SanctuaryStage.vue';
import { microNotice } from '../../copy';
import { useGame } from '../../stores/game';
import { useModals } from '../../stores/modals';

const props = defineProps<{
  realmName: string;
  xiuwei: readonly (string | number)[];
  cultivatePrep: boolean;
  breakReady: boolean;
  breakNeed: number;
  breakGap: string | number;
  xiuweiNow: number;
  xiuweiRatio: string | number;
  highlight: boolean;
  error: string;
  notice: string;
  cultivation: string;
}>();

defineEmits<{
  'open-break': [];
  'open-encounter': [];
}>();

const game = useGame();
const modals = useModals();
const secludeOpen = ref(false);
const actionGroup = ref<'practice' | 'outside'>('practice');
/** C3/C4 沙盒演武：只切换内嵌演武卡，不消耗真实资源。 */
const miniDrill = ref<'none' | 'escort' | 'break-trial'>('none');
/** 故事引导线只读投影：只用于决定首屏焦点（是否把主线故事放在最前、弱化修行卡）。 */
const journeyStage = computed(() => (game.state ? journeyView(game.state, CONTENT).stage : 'idle'));
const hasStory = computed(() => journeyStage.value !== 'idle');
</script>

<template>
  <section class="tab-page actions-tab">
    <div class="play-split actions-split">
      <SanctuaryStage
        :realm-name="realmName"
        :xiuwei="xiuwei"
        :break-ready="breakReady"
        :break-need="breakNeed"
        :break-gap="breakGap"
        :xiuwei-now="xiuweiNow"
        :xiuwei-ratio="xiuweiRatio"
        :cultivation="cultivation"
        :seclude-open="secludeOpen"
        @open-map="modals.open('map')"
        @open-encounter="$emit('open-encounter')"
        @open-seclude="secludeOpen = true"
      />

      <div class="play-split-pane ac-pane">
        <p v-if="error" class="err ac-msg">{{ error }}</p>
        <p v-else-if="notice" class="ok ac-msg" role="status">{{ microNotice(notice) }}</p>

        <!-- B1：有主线引导时，主场景故事是第一焦点；无主线时正常行事。 -->
        <JourneyCard v-if="hasStory" />

        <div class="ac-cultivate" :class="{ 'ac-cultivate--quiet': hasStory }">
          <CultivateCard
            :realm-name="realmName"
            :xiuwei="xiuwei"
            :cultivate-prep="cultivatePrep"
            :break-ready="breakReady"
            :break-need="breakNeed"
            :break-gap="breakGap"
            :xiuwei-now="xiuweiNow"
            :xiuwei-ratio="xiuweiRatio"
            :highlight="highlight"
            :seclude-open="secludeOpen"
            @update:seclude-open="secludeOpen = $event"
            @open-break="$emit('open-break')"
          />
        </div>

        <EventChainCard v-if="!hasStory" />

        <section class="play-card ac-board" aria-label="历练行动">
          <div class="play-kicker">
            <h3>历练行事</h3>
            <div class="ac-groups" role="tablist" aria-label="行动分组">
              <button
                type="button"
                role="tab"
                class="ac-group-btn"
                :class="{ on: actionGroup === 'practice' }"
                :aria-selected="actionGroup === 'practice'"
                data-testid="action-group-practice"
                @click="actionGroup = 'practice'"
              >
                演武
              </button>
              <button
                type="button"
                role="tab"
                class="ac-group-btn"
                :class="{ on: actionGroup === 'outside' }"
                :aria-selected="actionGroup === 'outside'"
                data-testid="action-group-outside"
                @click="actionGroup = 'outside'"
              >
                外出
              </button>
            </div>
          </div>

          <template v-if="actionGroup === 'practice'">
            <button
              type="button"
              class="ac-combat-row"
              data-testid="action-start-combat"
              @click="game.dispatch('start-combat', { origin: { kind: 'practice' } })"
            >
              <span class="ac-combat-copy">
                <span class="ac-row-head">
                  <span class="wd-badge jade">演武</span>
                  <b>模拟斗法</b>
                </span>
                <span class="ac-row-note"
                  >检验当前手段的同境切磋；可随时退出，气血、灵力、丹符与寿元战后尽数复原</span
                >
              </span>
              <span class="ac-combat-cta">迎战 →</span>
            </button>

            <div class="ac-practice-presets" aria-label="演武试炼题">
              <span class="ac-practice-label">演武题：</span>
              <button
                type="button"
                class="wd-chip"
                data-testid="practice-preset-sword"
                @click="
                  game.dispatch('start-combat', {
                    origin: { kind: 'practice' },
                    foe: { name: '演武剑傀', style: 'sword', el: 'metal' },
                  })
                "
              >
                剑与盾
              </button>
              <button
                type="button"
                class="wd-chip"
                data-testid="practice-preset-fire"
                @click="
                  game.dispatch('start-combat', {
                    origin: { kind: 'practice' },
                    foe: { name: '演武炎傀', style: 'fire', el: 'fire' },
                  })
                "
              >
                火与潮
              </button>
              <button
                type="button"
                class="wd-chip"
                data-testid="practice-preset-water"
                @click="
                  game.dispatch('start-combat', {
                    origin: { kind: 'practice' },
                    foe: { name: '演武寒傀', style: 'water', el: 'water' },
                  })
                "
              >
                水与镜
              </button>
              <button
                type="button"
                class="wd-chip"
                :class="{ on: miniDrill === 'escort' }"
                data-testid="practice-open-escort"
                @click="miniDrill = miniDrill === 'escort' ? 'none' : 'escort'"
              >
                护运演武
              </button>
              <button
                type="button"
                class="wd-chip"
                :class="{ on: miniDrill === 'break-trial' }"
                data-testid="practice-open-break-trial"
                @click="miniDrill = miniDrill === 'break-trial' ? 'none' : 'break-trial'"
              >
                破境试炼
              </button>
            </div>
            <EscortPracticeCard v-if="miniDrill === 'escort'" />
            <BreakTrialPracticeCard v-else-if="miniDrill === 'break-trial'" />
          </template>

          <template v-else>
            <div class="ac-grid">
              <button
                type="button"
                class="action-card"
                data-testid="action-wild"
                @click="game.dispatch('world-action', { name: 'do_xing', args: ['wild'] })"
              >
                <span class="ac-card-head">
                  <b>山野历练</b>
                  <small>外出</small>
                </span>
                <span>占一旬 · 可能遇敌</span>
              </button>
              <button
                type="button"
                class="action-card"
                data-testid="action-market"
                @click="game.dispatch('world-action', { name: 'do_xing', args: ['market'] })"
              >
                <span class="ac-card-head">
                  <b>坊市打探</b>
                  <small>外出</small>
                </span>
                <span>占一旬 · 听闻世情</span>
              </button>
              <button
                type="button"
                class="action-card"
                data-testid="action-rest"
                @click="game.dispatch('world-action', { name: 'do_rest', args: [1] })"
              >
                <span class="ac-card-head">
                  <b>静养一月</b>
                  <small>尘世</small>
                </span>
                <span>调养气血 · 世界行动</span>
              </button>
              <button
                type="button"
                class="action-card"
                data-testid="action-meet"
                @click="game.dispatch('world-action', { name: 'do_meetnp' })"
              >
                <span class="ac-card-head">
                  <b>外出访友</b>
                  <small>尘世</small>
                </span>
                <span>结识有缘之人</span>
              </button>
              <button
                v-if="cultivation !== 'xian'"
                type="button"
                class="action-card"
                data-testid="action-trustee"
                @click="game.dispatch('world-action', { name: 'do_trustee', args: [] })"
              >
                <span class="ac-card-head">
                  <b>请故人守庙</b>
                  <small>尘世</small>
                </span>
                <span>好感 ≥40 · 稳固人锚</span>
              </button>
            </div>
            <p class="ac-board-hint">入市行事占一旬；逛坊市货架请切到「炼艺 · 百工」。</p>
          </template>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ac-msg {
  margin: 0;
}
.ac-board {
  display: grid;
  gap: 9px;
  padding: 11px 13px;
}
.ac-groups {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
}
.ac-group-btn {
  border: 0;
  border-radius: 999px;
  padding: 3px 12px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.ac-group-btn.on {
  background: var(--jade-deep);
  color: var(--paper);
  font-weight: 600;
}
.ac-board-hint {
  color: var(--muted);
  font-size: 11.5px;
}
.ac-combat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  max-width: 340px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--jade) 42%, var(--edge));
  border-radius: var(--radius-soft);
  background: linear-gradient(
    96deg,
    color-mix(in srgb, var(--jade) 10%, var(--panel-surface)),
    var(--paper2)
  );
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}
.ac-combat-row:hover {
  border-color: var(--gold);
  background: color-mix(in srgb, var(--jade) 14%, var(--panel-surface));
}
.ac-combat-copy {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.ac-row-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ac-row-head b {
  color: var(--jade-deep);
  font-size: 14px;
  letter-spacing: 1.5px;
}
.ac-row-note {
  color: var(--muted);
  font-size: 11.5px;
}
.ac-combat-cta {
  flex: none;
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--jade-deep);
  color: var(--button-ink, #fff);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}
.ac-practice-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.ac-practice-label {
  font-size: 11.5px;
  color: var(--muted);
}
.ac-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.action-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 9px 11px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease;
}
.action-card:hover {
  border-color: var(--jade);
  background: var(--row-hover);
}
.ac-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ac-card-head b {
  color: var(--jade-deep);
  font-size: 13.5px;
  letter-spacing: 1.2px;
}
.ac-card-head small {
  color: var(--muted);
  font-size: 10.5px;
}
.action-card > span:last-child {
  color: var(--muted);
  font-size: 11.5px;
}
/* 有主线时修行卡让位给主场景故事：仍在原位可点，只弱化视觉权重（不隐藏、不移除功能）。 */
.ac-cultivate--quiet {
  opacity: 0.84;
  filter: saturate(0.86);
}
.ac-cultivate--quiet :deep(.play-card) {
  box-shadow: none;
}
@media (max-width: 520px) {
  .ac-practice-presets {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .ac-practice-label {
    font-size: 11.5px;
    color: var(--muted);
  }
  .ac-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (prefers-reduced-motion: reduce) {
  .ac-combat-row,
  .action-card {
    transition: none;
  }
}
</style>
