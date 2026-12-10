<script setup lang="ts">
/**
 * 页签路由（Arch-1 · A3-1）。
 *
 * 原来 PlayView 里是一条 20 多分支的 `v-else-if` 链，加一个页签要改三处
 * （play-tabs.ts、面板集合、这条链）。集中到这里之后，PlayView 只剩装配，
 * 新页签的落点唯一。判定顺序保持不变：特例页（行事/百工/构筑/人事）→ 面板集合 → 纪事/账目/行囊/道基。
 */
import ActionsTab from './ActionsTab.vue';
import CraftTab from './CraftTab.vue';
import BuildTab from './BuildTab.vue';
import RelationsTab from './RelationsTab.vue';
import PanelPages from './PanelPages.vue';
import ChronicleTab from './ChronicleTab.vue';
import LedgerTab from './LedgerTab.vue';
import BagTab from './BagTab.vue';
import PersonTab from './PersonTab.vue';
import { isPanelTab } from './panel-pages';
import { usePlayContext } from './play-context';

const {
  game,
  modals,
  tab,
  selectTab,
  selectLogFilter,
  moreOpen,
  categories,
  moreCategories,
  chronicleView,
  logs,
  logFilter,
  cultivate,
  legacy,
  realmName,
  xiuwei,
  xiuweiNow,
  breakReady,
  breakNeed,
  breakGap,
  xiuweiRatio,
  cultivateHighlight,
  openBreak,
  bannerFangshi,
  bannerRenshi,
  ledgerRows,
  ledgerIncomeTotal,
  ledgerExpenseTotal,
  hasLedgerEntries,
  bagCount,
  cultivationLabel,
  alignmentLabel,
  alignmentEndingId,
  alignmentAxisValue,
  rootName,
  bodyName,
  railLingqiName,
  life,
  gongfaNames,
  personElementText,
  portraitArtKey,
  alignmentRatioZheng,
  alignmentRatioMo,
  num,
  round,
} = usePlayContext();
</script>

<template>
  <ActionsTab
    v-if="tab === 'actions'"
    :realm-name="realmName"
    :xiuwei="xiuwei"
    :cultivate-prep="Boolean(cultivate?.prep)"
    :break-ready="breakReady"
    :break-need="breakNeed"
    :break-gap="breakGap"
    :xiuwei-now="xiuweiNow"
    :xiuwei-ratio="xiuweiRatio"
    :highlight="cultivateHighlight"
    :error="game.error"
    :notice="game.notice"
    :cultivation="String(legacy.cultivation ?? '')"
    @open-break="openBreak"
    @open-encounter="modals.open('encounter')"
  />

  <CraftTab v-else-if="tab === 'craft'" :banner="bannerFangshi" @open-arts="modals.open('arts')" />

  <BuildTab v-else-if="tab === 'build'" />
  <RelationsTab
    v-else-if="tab === 'relations'"
    :banner="bannerRenshi"
    @open-social="modals.open('social')"
  />
  <PanelPages v-else-if="isPanelTab(tab)" :tab="tab" />

  <section v-else-if="tab === 'chronicle'" class="tab-page">
    <ChronicleTab
      :categories="categories"
      :more-categories="moreCategories"
      :filter="logFilter"
      :more-open="moreOpen"
      :count="logs.length"
      :rows="chronicleView"
      @select="selectLogFilter"
      @update:more-open="moreOpen = $event"
      @chronicle="modals.open('chronicle')"
    />
  </section>

  <LedgerTab
    v-else-if="tab === 'ledger'"
    :stones="round(legacy.stones)"
    :income-total="ledgerIncomeTotal"
    :expense-total="ledgerExpenseTotal"
    :rows="ledgerRows"
    :bag-count="bagCount"
    :has-entries="hasLedgerEntries"
    @open-bag="selectTab('bag')"
  />

  <BagTab v-else-if="tab === 'bag'" />

  <PersonTab
    v-else-if="tab === 'foundation'"
    :name="String(legacy.name || '无名')"
    :realm-name="realmName"
    :cultivation-label="cultivationLabel"
    :alignment-text="alignmentLabel(alignmentAxisValue)"
    :alignment-tone="
      alignmentAxisValue >= 100 ? 'jade' : alignmentAxisValue <= -100 ? 'cinnabar' : 'ink'
    "
    :root-name="String(rootName)"
    :body-name="String(bodyName)"
    :xiuwei="xiuwei"
    :life="life"
    :lingqi-name="railLingqiName"
    :stones="round(legacy.stones)"
    :fame="round(legacy.fame)"
    :merit="num(legacy.merit)"
    :karma="num(legacy.karma)"
    :gongfa-text="gongfaNames.join('、') || '—'"
    :element-text="personElementText"
    :path-hint="cultivate?.cultivation === 'shen' ? '神道' : '仙道'"
    :portrait-art-key="portraitArtKey"
    :ratio-zheng="alignmentRatioZheng"
    :ratio-mo="alignmentRatioMo"
    :hp-max="num(legacy.hpMax)"
    :mp-max="num(legacy.mpMax)"
    :quench="num(legacy.quench)"
    :ending-gate="
      Boolean(alignmentEndingId(alignmentAxisValue, num(legacy.merit), num(legacy.karma)))
    "
  />
</template>

<style scoped>
/**
 * 纪事页的滚动容器。
 *
 * 原先这条规则挂在 play-view.css 上（PlayView 自己的模板里），页签链搬到本组件后，
 * scoped 样式不再跨组件生效——所以这条规则跟着标记一起搬过来。其余页签的
 * `.tab-page` 都在各自组件里自带一份，口径一致。
 */
.tab-page {
  min-width: 0;
  padding: var(--sp-3);
  /* 横向溢出隐藏：tab-scene / pagehead.is-scene 负 margin 曾撑出横向滚动条；
     纵向保留内滚。overflow-x:clip 不创建滚动上下文（B4 滚到底 §4.2 第8条）。 */
  overflow-x: clip;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
}
</style>
