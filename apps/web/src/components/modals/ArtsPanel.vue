<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildArtsModel } from '../modal-model';
import { runModalAction } from './useModalActions';
import PlanBArt from '../PlanBArt.vue';
import ItemIcon from '../ItemIcon.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../ui/SegmentedTabs.vue';
import InkSelect, { type InkSelectOption } from '../ui/InkSelect.vue';

type ArtTab = 'skills' | 'shentong';
type EquipFilter = 'all' | 'equipped' | 'unequipped';
const game = useGame();
const tab = ref<ArtTab>('skills');
const equipFilter = ref<EquipFilter>('all');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const arts = computed(() => buildArtsModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const tabItems = computed<SegmentedTabItem[]>(() => [
  { id: 'skills', label: '术法', badge: arts.value.skills.length },
  { id: 'shentong', label: '神通', badge: arts.value.shentong.length },
]);
const baseList = computed(() => (tab.value === 'skills' ? arts.value.skills : arts.value.shentong));
const filterOptions = computed<InkSelectOption[]>(() => [
  { value: 'all', label: '全部状态', count: baseList.value.length },
  { value: 'equipped', label: '仅已装', count: baseList.value.filter((a) => a.equipped).length },
  {
    value: 'unequipped',
    label: '仅未装',
    count: baseList.value.filter((a) => !a.equipped).length,
  },
]);
const shown = computed(() => {
  if (equipFilter.value === 'equipped') return baseList.value.filter((a) => a.equipped);
  if (equipFilter.value === 'unequipped') return baseList.value.filter((a) => !a.equipped);
  return baseList.value;
});

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="arts-modal modal-panel" aria-label="术法与神通">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">已学与已装皆由当前存档派生，装卸后立即生效。</p>
      </div>
    </div>

    <div class="arts-toolbar">
      <SegmentedTabs
        :model-value="tab"
        :items="tabItems"
        aria-label="术法分类"
        @update:model-value="(v) => (tab = v as ArtTab)"
      />
      <InkSelect
        :model-value="equipFilter"
        :options="filterOptions"
        prefix="筛选"
        aria-label="筛选术法装配状态"
        :active-highlight="equipFilter !== 'all'"
        @update:model-value="(v) => (equipFilter = v as EquipFilter)"
      />
    </div>

    <section class="wd-section arts-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>{{ tab === 'skills' ? '术法' : '神通' }}</h2>
          <span class="wd-section-hint">
            <template v-if="tab === 'skills'">
              已学 {{ baseList.length }} 门 · 自由格 {{ arts.skillSlots.used }}/{{
                arts.skillSlots.limit
              }}（直取不占格 · {{ arts.skillSlots.nextHint }}）
            </template>
            <template v-else>已学 {{ baseList.length }} 门</template>
          </span>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge ink">{{ shown.length }} 项</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div v-if="shown.length" class="wd-itemgrid arts-grid">
          <article v-for="art in shown" :key="`${tab}:${art.id}`" class="wd-item art-item art-row">
            <div class="wd-item-art">
              <PlanBArt v-if="art.artKey" :art-key="art.artKey" :label="art.name" size="sm" />
              <ItemIcon v-else :id="art.id" table="SKILLS" :mark="art.name.slice(0, 1)" />
            </div>
            <div class="wd-item-copy">
              <div class="art-item-heading">
                <b class="wd-item-name">{{ art.name }}</b>
                <span :class="tab === 'skills' ? 'wd-badge jade' : 'wd-badge gold'">
                  {{ tab === 'skills' ? '术法' : '神通' }}
                </span>
              </div>
              <p v-if="art.description" class="wd-item-sub">{{ art.description }}</p>
              <p v-else class="wd-item-sub">暂无说明</p>
              <div class="wd-item-badges">
                <span class="wd-badge ink">{{
                  art.level || (tab === 'skills' ? '术法' : '神通')
                }}</span>
                <span
                  :class="
                    art.equipped ? 'wd-badge jade' : art.reserved ? 'wd-badge gold' : 'wd-badge ink'
                  "
                >
                  {{ art.equipped ? '已装' : art.reserved ? '备用' : '未装' }}
                </span>
              </div>
              <div class="art-item-actions">
                <button
                  type="button"
                  class="btn ghost sm art-item-action"
                  :disabled="!canAct || !!art.action?.disabledReason"
                  :title="art.action?.disabledReason"
                  @click="run(art.action)"
                >
                  {{ art.action?.disabledReason ?? art.action?.label ?? '暂不可用' }}
                </button>
                <button
                  v-if="art.reserveAction"
                  type="button"
                  class="btn ghost sm art-item-action"
                  :disabled="!canAct"
                  :title="art.reserveAction.hint"
                  @click="run(art.reserveAction)"
                >
                  {{ art.reserveAction.label }}
                </button>
              </div>
            </div>
          </article>
        </div>
        <p v-else class="empty">此栏尚无已学内容。</p>
      </div>
    </section>
  </section>
</template>

<style scoped>
.art-item-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.arts-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.arts-section {
  margin-top: 0;
}
.arts-grid {
  max-height: var(--wd-pane-scroll-md, clamp(250px, 48vh, 430px));
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.art-item {
  align-items: start;
}
.art-item-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.art-item-action {
  width: 100%;
  margin-top: 6px;
}
@media (max-width: 680px) {
  .art-item-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
