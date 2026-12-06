<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import { useGame } from '../../stores/game';
import { useModals, type ModalId } from '../../stores/modals';
import ArtsPanel from './ArtsPanel.vue';
import BagPanel from './BagPanel.vue';
import BreakPanel from './BreakPanel.vue';
import ChroniclePanel from './ChroniclePanel.vue';
import EncounterPanel from './EncounterPanel.vue';
import GameModal from './GameModal.vue';
import SavePanel from './SavePanel.vue';
import SocialPanel from './SocialPanel.vue';
import WorldMapPanel from '../WorldMapPanel.vue';

const modals = useModals();
const game = useGame();
watch(
  [() => game.prompt, () => game.hasGame],
  ([prompt, hasGame]) => {
    if (prompt || !hasGame) modals.close();
  },
  { immediate: true },
);
onBeforeUnmount(() => modals.close());
const panels = {
  bag: BagPanel,
  arts: ArtsPanel,
  break: BreakPanel,
  social: SocialPanel,
  encounter: EncounterPanel,
  save: SavePanel,
  chronicle: ChroniclePanel,
  map: WorldMapPanel,
};
const meta: Record<ModalId, { title: string; description: string; size: 'medium' | 'large' }> = {
  bag: { title: '行囊与装备', description: '清点身外之物，装卸术法与神通。', size: 'large' },
  arts: {
    title: '术法与神通',
    description: '所学即所用，装配与卸下都在一念之间。',
    size: 'medium',
  },
  break: { title: '破境准备', description: '择地、备丹、护法，再问天时。', size: 'large' },
  social: { title: '人情关系', description: '故人之恩、未了之约，皆在此册。', size: 'large' },
  encounter: { title: '奇遇与事件', description: '眼前机缘，旧日因果。', size: 'medium' },
  save: { title: '存档与备份', description: '本机、云端与文本码，一处管全部。', size: 'medium' },
  chronicle: {
    title: '起居注',
    description: '一生行止，皆从已记之年谱中来；此处只述，不添一字。',
    size: 'large',
  },
  map: {
    title: '世界舆图',
    description: '五州形胜、道路远近与各处去处，皆在此图。',
    size: 'large',
  },
};
const activeMeta = computed(() => (modals.activeId ? meta[modals.activeId] : null));
const activePanel = computed(() => (modals.activeId ? panels[modals.activeId] : null));
// 仪式型（破境/结局/起居注）用 ritual 纸卡，其余工具型用默认。
const activeVariant = computed(() => (modals.activeId === 'chronicle' ? 'ritual' : 'tool'));

function setOpen(open: boolean): void {
  if (!open) modals.close();
}
</script>

<template>
  <GameModal
    :open="modals.isOpen"
    :title="activeMeta?.title ?? ''"
    :test-id="modals.activeId ? `dialog-${modals.activeId}` : undefined"
    :description="activeMeta?.description ?? ''"
    :size="activeMeta?.size ?? 'medium'"
    :variant="activeVariant"
    @update:open="setOpen"
    @close="modals.close()"
  >
    <component
      :is="activePanel"
      v-if="activePanel"
      :key="modals.activeId ?? ''"
      @close="modals.close()"
    />
  </GameModal>
</template>
