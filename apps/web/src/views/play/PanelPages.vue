<script setup lang="ts">
/**
 * 统一面板容器（从 PlayView 拆出）：按页签 id 渲染对应面板。
 * 只做分发，不读写游戏状态；加载/错误占位与 PlayView 原行为一致。
 */
import { defineAsyncComponent, h } from 'vue';
import TabScene from './TabScene.vue';
import CaveDirections from './CaveDirections.vue';

defineProps<{ tab: string }>();

const AsyncPanelLoading = {
  render: () => h('div', { class: 'async-panel-state', role: 'status' }, '卷宗展开中…'),
};
const AsyncPanelError = {
  setup: () => () =>
    h('div', { class: 'async-panel-state is-error', role: 'alert' }, [
      h('p', '此处卷宗未能展开，可能是页面资源加载失败。'),
      h(
        'button',
        {
          class: 'btn ghost',
          'data-testid': 'async-retry',
          onClick: () => window.location.reload(),
        },
        '重新展开',
      ),
    ]),
};
const asyncPanel = <T,>(loader: () => Promise<T>) =>
  defineAsyncComponent({
    loader: loader as never,
    loadingComponent: AsyncPanelLoading,
    errorComponent: AsyncPanelError,
    delay: 150,
    timeout: 15_000,
  });

const TrialPanel = asyncPanel(() => import('../../components/TrialPanel.vue'));
const AdvancedPanels = asyncPanel(() => import('../../components/AdvancedPanels.vue'));
const TimedPanel = asyncPanel(() => import('../../components/TimedPanel.vue'));
const CompanionPanel = asyncPanel(() => import('../../components/CompanionPanel.vue'));
const RuinPanel = asyncPanel(() => import('../../components/RuinPanel.vue'));
const DungeonPanel = asyncPanel(() => import('../../components/DungeonPanel.vue'));
const AuctionPanel = asyncPanel(() => import('../../components/AuctionPanel.vue'));
const PlanBPanel = asyncPanel(() => import('../../components/PlanBPanel.vue'));
const GamePanels = asyncPanel(() => import('../../components/GamePanels.vue'));

const APERTURE_PAGES = ['daotrace', 'totems', 'codex'] as const;
const NEST_PAGES = ['spirits', 'spiritCombos', 'warBeasts'] as const;
const SECT_PAGES = ['sect'] as const;
const CAVE_PAGES = ['cave'] as const;
const TITLE_PAGES = ['titles'] as const;
const FAMILY_PAGES = ['family'] as const;
const SHINTO_PAGES = ['shinto'] as const;
const LIFE_PAGES = ['life'] as const;
const META_PAGES = ['meta'] as const;
</script>

<template>
  <section v-if="tab === 'timed'" class="tab-page">
    <TimedPanel />
  </section>
  <section v-else-if="tab === 'levels'" class="tab-page">
    <TrialPanel />
  </section>
  <section v-else-if="tab === 'companions'" class="tab-page">
    <CompanionPanel />
  </section>
  <section v-else-if="tab === 'ruin'" class="tab-page">
    <RuinPanel />
  </section>
  <section v-else-if="tab === 'dungeon'" class="tab-page">
    <DungeonPanel />
  </section>
  <section v-else-if="tab === 'auction'" class="tab-page">
    <AuctionPanel />
  </section>
  <section v-else-if="tab === 'expansion'" class="tab-page">
    <PlanBPanel :only="APERTURE_PAGES" banner="ui_banner_daozang" />
  </section>
  <section v-else-if="tab === 'spirits'" class="tab-page">
    <PlanBPanel :only="NEST_PAGES" title="兽苑" :summary="false" banner="ui_banner_guchao" />
  </section>
  <section v-else-if="tab === 'cave'" class="tab-page">
    <TabScene fallback-key="front_cave_center" alt="洞天福地" label="福地" />
    <CaveDirections />
    <PlanBPanel :only="CAVE_PAGES" title="福地" :summary="false" />
  </section>
  <section v-else-if="tab === 'shinto'" class="tab-page">
    <AdvancedPanels :only="SHINTO_PAGES" />
  </section>
  <section v-else-if="tab === 'family'" class="tab-page">
    <AdvancedPanels :only="FAMILY_PAGES" />
  </section>
  <section v-else-if="tab === 'titles'" class="tab-page">
    <PlanBPanel :only="TITLE_PAGES" title="道号" :summary="false" />
  </section>
  <section v-else-if="tab === 'life'" class="tab-page">
    <AdvancedPanels :only="LIFE_PAGES" />
  </section>
  <section v-else-if="tab === 'meta'" class="tab-page">
    <AdvancedPanels :only="META_PAGES" />
  </section>
  <section v-else-if="tab === 'sect'" class="tab-page">
    <GamePanels :only="SECT_PAGES" />
  </section>
</template>
