<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import { microNotice } from '../copy';
import { buildCraftModel, buildMarketModel, buildSectModel, type PanelAction } from './panel-model';
import MarketPanel from './game-panels/MarketPanel.vue';
import CraftWorkbench from './game-panels/CraftWorkbench.vue';
import SectPanel from './game-panels/SectPanel.vue';
import './game-panels/game-panels.css';

type PanelTab = 'market' | 'craft' | 'sect';

const props = withDefaults(
  defineProps<{
    /** 只渲染这几页：炼艺留坊市+四艺，据点宗门单页不渲染子芯片。 */
    only?: readonly PanelTab[];
  }>(),
  { only: undefined },
);

const game = useGame();
const furnaceOpen = ref(false);
let furnaceTimer: ReturnType<typeof setTimeout> | null = null;

const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const market = computed(() => buildMarketModel(legacy.value));
const craft = computed(() => buildCraftModel(legacy.value));
const sect = computed(() => buildSectModel(legacy.value));
const canAct = computed(() => game.phase === 'play');

const allTabs: { id: PanelTab; label: string }[] = [
  { id: 'market', label: '坊市' },
  { id: 'craft', label: '四艺' },
  { id: 'sect', label: '宗门' },
];
const tabs = computed(() =>
  props.only ? allTabs.filter((item) => props.only?.includes(item.id)) : allTabs,
);
const tab = ref<PanelTab>((tabs.value[0]?.id ?? 'market') as PanelTab);

function run(action: PanelAction | null): void {
  if (!action || action.disabledReason || !canAct.value) return;
  if (action.name === 'do_craftgo') {
    furnaceOpen.value = false;
    void nextTick(() => {
      furnaceOpen.value = true;
    });
    if (furnaceTimer) clearTimeout(furnaceTimer);
    furnaceTimer = setTimeout(() => {
      furnaceOpen.value = false;
    }, 1100);
  }
  game.dispatch('world-action', { name: action.name, args: [...action.args] });
}

function runGather(spotId: string, count: number | 'max'): void {
  if (!canAct.value) return;
  game.dispatch('world-action', { name: 'do_gather', args: [spotId, count] });
}

onBeforeUnmount(() => {
  if (furnaceTimer) clearTimeout(furnaceTimer);
});
</script>

<template>
  <section class="game-panels" aria-label="玩法面板">
    <div v-if="tabs.length > 1 || $slots.toolbar" class="gp-toolbar">
      <nav v-if="tabs.length > 1" class="gp-tabs wd-chips" aria-label="玩法分类">
        <button
          v-for="item in tabs"
          :key="item.id"
          :data-testid="'panel-tab-' + item.id"
          type="button"
          class="tab wd-chip"
          :class="{ on: tab === item.id }"
          :aria-pressed="tab === item.id"
          @click="tab = item.id"
        >
          {{ item.label }}
        </button>
      </nav>
      <slot name="toolbar" />
    </div>

    <p v-if="game.error" class="gp-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="gp-message ok" role="status">
      {{ microNotice(game.notice) }}
    </p>
    <p v-if="!canAct" class="gp-message note">当前阶段不可执行世界动作。</p>

    <MarketPanel v-show="tab === 'market'" :market="market" :can-act="canAct" @run="run" />
    <CraftWorkbench
      v-show="tab === 'craft'"
      :craft="craft"
      :stones="market.stones"
      :can-act="canAct"
      :furnace-open="furnaceOpen"
      @run="run"
      @toggle-furnace="furnaceOpen = !furnaceOpen"
      @gather="runGather"
      @open-market="tab = 'market'"
    />
    <SectPanel v-if="tab === 'sect'" :sect="sect" :can-act="canAct" @run="run" />
  </section>
</template>
