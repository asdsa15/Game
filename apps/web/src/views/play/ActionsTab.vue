<script setup lang="ts">
/**
 * 行事页（从 PlayView.vue 拆出）。
 *
 * 修炼卡、试炼/外出/尘世三组行动。派生数值由父层传入；
 * 行动与闭关直接走 core 命令，破境/奇遇只发意图。
 */
import PageHeader from '../../components/ui/PageHeader.vue';
import CultivateCard from './CultivateCard.vue';
import EventChainCard from '../../components/EventChainCard.vue';
import { microNotice } from '../../copy';
import { useGame } from '../../stores/game';
import { useModals } from '../../stores/modals';

defineProps<{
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
</script>

<template>
  <section class="tab-page">
    <!-- P5：统一页头，合并原「场景条 + 正文标题」的双重页头（规格书 §5.4）。 -->
    <PageHeader title="行事" note="尘世诸事，各占一旬。" banner="ui_banner_xingshi" art-key="wild">
      <template #side>
        <button
          class="page-link"
          type="button"
          data-testid="link-world-map"
          @click="modals.open('map')"
        >
          世界舆图 · 五州形胜 →
        </button>
        <button
          class="page-link"
          type="button"
          data-testid="link-encounter"
          @click="$emit('open-encounter')"
        >
          奇遇事件 · 眼前机缘 →
        </button>
      </template>
    </PageHeader>
    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="notice" class="ok" role="status">{{ microNotice(notice) }}</p>
    <EventChainCard />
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
      @open-break="$emit('open-break')"
    />
    <div class="section-title world-title">
      <h2>试炼</h2>
      <span class="hint">与同阶敌手斗法</span>
    </div>
    <div class="action-grid">
      <button
        class="action-card"
        data-testid="action-start-combat"
        @click="game.dispatch('start-combat')"
      >
        <b>主动斗法</b><span>查看敌方意图，以术法、符箓或身法取胜</span>
      </button>
    </div>
    <div class="section-title world-title">
      <h2>外出</h2>
      <span class="hint">山野历练与坊市打探</span>
    </div>
    <div class="action-grid">
      <button
        class="action-card"
        data-testid="action-wild"
        @click="game.dispatch('world-action', { name: 'do_xing', args: ['wild'] })"
      >
        <b>山野历练</b><span>占一旬 · 可能遇敌</span>
      </button>
      <button
        class="action-card"
        data-testid="action-market"
        @click="game.dispatch('world-action', { name: 'do_xing', args: ['market'] })"
      >
        <b>坊市打探</b><span>占一旬 · 听闻世情</span>
      </button>
    </div>
    <div class="section-title world-title">
      <h2>尘世</h2>
      <span class="hint">尘世诸事，各占一旬。</span>
    </div>
    <div class="action-grid">
      <button
        class="action-card"
        data-testid="action-rest"
        @click="game.dispatch('world-action', { name: 'do_rest', args: [1] })"
      >
        <b>静养一月</b><span>调养气血 · 世界行动</span></button
      ><button
        class="action-card"
        data-testid="action-meet"
        @click="game.dispatch('world-action', { name: 'do_meetnp' })"
      >
        <b>外出访友</b><span>结识有缘之人</span>
      </button>
      <button
        v-if="cultivation !== 'xian'"
        class="action-card"
        data-testid="action-trustee"
        @click="game.dispatch('world-action', { name: 'do_trustee', args: [] })"
      >
        <b>请故人守庙</b><span>好感 ≥40 · 稳固人锚</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.action-grid {
  display: grid;
  /* G1：auto-fill 而非 auto-fit——孤卡不撑满整行（1355px 横条根因）。 */
  grid-template-columns: repeat(auto-fill, minmax(240px, 340px));
  justify-content: start;
  gap: 8px;
}
.action-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  padding: 14px;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: var(--panel-surface);
  cursor: pointer;
}
.action-card:hover {
  border-color: var(--jade);
  background: var(--row-hover);
}
.action-card b {
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.action-card span {
  color: var(--muted);
  font-size: 12px;
}
.world-title {
  margin-top: 24px;
}
</style>
