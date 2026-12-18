<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { CORE_ARTIFACT_IDS, CORE_ARTIFACT_SCENES } from '../../scene-assets';
import { resolveUiBanner, resolveUiStage } from '../../ui-art';
import SceneImage from '../SceneImage.vue';
import ItemIcon from '../ItemIcon.vue';
import { buildArtsModel, buildBagModel, type BagItemModel } from '../modal-model';
import EmptyState from '../ui/EmptyState.vue';
import InkSelect, { type InkSelectOption } from '../ui/InkSelect.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../ui/SegmentedTabs.vue';
import { runModalAction } from './useModalActions';

type BagFilter = 'all' | BagItemModel['category'];
type BagMode = 'items' | 'skills' | 'shentong';

withDefaults(defineProps<{ split?: boolean }>(), { split: false });

const EQUIP_SLOTS = [
  { key: 'atk', label: '兵刃', glyph: '刃' },
  { key: 'body', label: '护身', glyph: '护' },
  { key: 'move', label: '行装', glyph: '行' },
] as const;

const game = useGame();
const bannerUrl = computed(() => resolveUiBanner('ui_banner_xingnang'));
/** 行囊器物展窗（ui_stage_bag_tray）：仅作纯器物展窗，**严禁**铺在文字卡片下（方案 §三·3.2）。 */
const trayUrl = resolveUiStage('ui_stage_bag_tray');
const mode = ref<BagMode>('items');
const filter = ref<BagFilter>('all');
const query = ref('');
const selectedKey = ref('');
const trayEl = ref<HTMLElement | null>(null);
const trayCapacity = ref(6);
let trayObserver: ResizeObserver | null = null;
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const bag = computed(() => buildBagModel(legacy.value));
const arts = computed(() => buildArtsModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const modeTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'items', label: '行囊', badge: bag.value.items.length, tone: 'jade' },
  { id: 'skills', label: '术法装卸', badge: arts.value.skills.length },
  { id: 'shentong', label: '神通装卸', badge: arts.value.shentong.length },
]);
const shownItems = computed(() => {
  const byCat =
    filter.value === 'all'
      ? bag.value.items
      : bag.value.items.filter((item) => item.category === filter.value);
  const q = query.value.trim().toLowerCase();
  if (!q) return byCat;
  return byCat.filter(
    (item) =>
      item.name.toLowerCase().includes(q) || (item.description ?? '').toLowerCase().includes(q),
  );
});
const filterOptions = computed<InkSelectOption[]>(() => [
  { value: 'all', label: '全部', count: bag.value.items.length },
  {
    value: 'item',
    label: '丹药杂物',
    count: bag.value.items.filter((item) => item.category === 'item').length,
  },
  {
    value: 'material',
    label: '药材材料',
    count: bag.value.items.filter((item) => item.category === 'material').length,
  },
  {
    value: 'talisman',
    label: '符箓',
    count: bag.value.items.filter((item) => item.category === 'talisman').length,
  },
]);
const categoryNames: Record<BagItemModel['category'], string> = {
  item: '丹药杂物',
  material: '药材材料',
  talisman: '符箓',
};
function itemKey(item: BagItemModel): string {
  return `${item.category}:${item.id}`;
}
const trayMode = computed(() => bag.value.items.length <= trayCapacity.value);
const showMoreItems = ref(false);
const visibleBagList = computed(() =>
  showMoreItems.value ? shownItems.value : shownItems.value.slice(0, 12),
);
const selectedItem = computed<BagItemModel | null>(() => {
  const pool = shownItems.value.length ? shownItems.value : bag.value.items;
  const hit = pool.find((item) => itemKey(item) === selectedKey.value);
  if (hit) return hit;
  return pool[0] ?? null;
});
function selectItem(item: BagItemModel): void {
  selectedKey.value = itemKey(item);
}
function resetBagFilters(): void {
  query.value = '';
  filter.value = 'all';
}
function measureTray(): void {
  const el = trayEl.value;
  if (!el) return;
  const width = el.clientWidth;
  const height = el.clientHeight;
  if (width < 80 || height < 80) return;
  const cols = Math.max(1, Math.floor(width / 88));
  const rows = Math.max(1, Math.floor(height / 78));
  trayCapacity.value = Math.max(1, Math.min(12, cols * rows));
}
onMounted(() => {
  measureTray();
  if (typeof ResizeObserver !== 'undefined' && trayEl.value) {
    trayObserver = new ResizeObserver(() => measureTray());
    trayObserver.observe(trayEl.value);
  }
});
onBeforeUnmount(() => {
  trayObserver?.disconnect();
});
const equippedBySlot = computed(() => {
  const map = new Map(bag.value.equipped.map((item) => [item.slot, item]));
  return EQUIP_SLOTS.map((slot) => ({
    ...slot,
    item: map.get(slot.key) ?? null,
  }));
});
const extraEquipped = computed(() =>
  bag.value.equipped.filter((item) => !EQUIP_SLOTS.some((slot) => slot.key === item.slot)),
);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const coreArtifacts = computed(() => {
  const owned = new Set(
    Array.isArray(legacy.value.arts)
      ? legacy.value.arts.filter((id): id is string => typeof id === 'string')
      : [],
  );
  const equipped = new Set(
    Object.values(record(legacy.value.equipped)).flatMap((value) => {
      const id = typeof value === 'string' ? value : record(value).id;
      return typeof id === 'string' ? [id] : [];
    }),
  );
  const rows = Array.isArray(CONTENT.SHOP) ? CONTENT.SHOP.map(record) : [];
  return CORE_ARTIFACT_IDS.flatMap((id) => {
    if (!owned.has(id)) return [];
    const row = rows.find((item) => item.id === id) ?? {};
    const description = [row.eff, row.desc].find(
      (value): value is string => typeof value === 'string' && value.length > 0,
    );
    return [
      {
        id,
        sceneKey: CORE_ARTIFACT_SCENES[id],
        name: typeof row.name === 'string' ? row.name : id,
        description: description ?? '核心法宝',
        equipped: equipped.has(id),
      },
    ];
  });
});

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="bag-modal modal-panel" aria-label="行囊与装备">
    <div v-if="game.error || game.notice" class="bag-notice">
      <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
      <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
    </div>

    <div class="bag-split" :class="{ 'is-split': split }">
      <aside class="bag-stage" aria-label="随身行装">
        <header class="bag-stage-hero">
          <img v-if="bannerUrl" :src="bannerUrl" alt="" class="bag-hero-img" aria-hidden="true" />
          <div class="bag-hero-scrim" aria-hidden="true" />
          <span class="bag-hero-balance tnum">
            灵石 <b>{{ bag.stones.toLocaleString('zh-CN') }}</b>
          </span>
          <div class="bag-hero-copy">
            <h3>行囊</h3>
            <p>随身行装 · 藏物 {{ bag.items.length }} 类</p>
          </div>
        </header>

        <div class="bag-stage-body">
          <section class="bag-stage-block" aria-label="身外之物">
            <div class="bag-block-head">
              <h4>身外之物</h4>
              <span class="muted tnum">{{ bag.equipped.length }} / {{ EQUIP_SLOTS.length }}</span>
            </div>
            <figure v-if="trayUrl" class="bag-tray-window">
              <img :src="trayUrl" alt="" aria-hidden="true" />
            </figure>
            <div class="bag-slot-grid">
              <div
                v-for="slot in equippedBySlot"
                :key="slot.key"
                class="bag-slot"
                :class="{ 'is-filled': Boolean(slot.item) }"
                :title="slot.item?.description || `${slot.label}位`"
              >
                <span class="bag-slot-label">{{ slot.label }}</span>
                <template v-if="slot.item">
                  <ItemIcon :id="slot.item.id" :mark="slot.item.name.slice(0, 1)" />
                  <b class="bag-slot-name">{{ slot.item.name }}</b>
                </template>
                <template v-else>
                  <span class="bag-slot-glyph" aria-hidden="true">{{ slot.glyph }}</span>
                  <span class="bag-slot-empty">未装</span>
                </template>
              </div>
            </div>
            <div v-if="extraEquipped.length" class="bag-extra-equip">
              <div
                v-for="item in extraEquipped"
                :key="`${item.slot}:${item.id}`"
                class="bag-extra-row"
              >
                <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
                <b>{{ item.name }}</b>
                <span class="modal-tag">{{ item.slotName || item.slot }}</span>
              </div>
            </div>
          </section>

          <section class="bag-stage-block" aria-label="已装术法">
            <div class="bag-block-head">
              <h4>已装术法</h4>
              <span class="muted tnum">{{ bag.skillsEquip.length }}</span>
            </div>
            <ul v-if="bag.skillsEquip.length" class="modal-chip-list bag-tray-chips">
              <li v-for="art in bag.skillsEquip" :key="art.id" :title="`skill.id: ${art.id}`">
                {{ art.label }}
              </li>
            </ul>
            <p v-else class="bag-tray-empty muted">暂未装配术法</p>
          </section>

          <section class="bag-stage-block" aria-label="已装神通">
            <div class="bag-block-head">
              <h4>已装神通</h4>
              <span class="muted tnum">{{ bag.stEquip.length }}</span>
            </div>
            <ul v-if="bag.stEquip.length" class="modal-chip-list bag-tray-chips">
              <li v-for="art in bag.stEquip" :key="art.id" :title="`shentong.id: ${art.id}`">
                {{ art.label }}
              </li>
            </ul>
            <p v-else class="bag-tray-empty muted">暂未装配神通</p>
          </section>

          <section v-if="coreArtifacts.length" class="bag-stage-block" aria-label="核心法宝">
            <div class="bag-block-head">
              <h4>核心法宝</h4>
              <span class="muted tnum">{{ coreArtifacts.length }} / 3</span>
            </div>
            <div class="bag-artifact-list">
              <article v-for="item in coreArtifacts" :key="item.id" class="bag-artifact-row">
                <SceneImage :asset-key="item.sceneKey" class="bag-artifact-thumb" />
                <div class="bag-artifact-copy">
                  <div class="bag-artifact-head">
                    <b>{{ item.name }}</b>
                    <span class="modal-tag" :class="{ 'tag-active': item.equipped }">
                      {{ item.equipped ? '已装' : '藏囊' }}
                    </span>
                  </div>
                  <p class="muted" :title="item.description">{{ item.description }}</p>
                </div>
              </article>
            </div>
          </section>
        </div>
      </aside>

      <div class="bag-pane">
        <SegmentedTabs
          :model-value="mode"
          :items="modeTabs"
          aria-label="行囊卷目"
          @update:model-value="(id) => (mode = id as BagMode)"
        />

        <section v-show="mode === 'items'" class="bag-pane-card">
          <div class="bag-pane-head">
            <h3>随身藏物</h3>
            <div class="bag-toolbar">
              <input
                v-model="query"
                type="search"
                class="bag-search"
                placeholder="筛物名…"
                aria-label="筛选行囊物品"
              />
              <InkSelect
                :model-value="filter"
                :options="filterOptions"
                prefix="类目"
                aria-label="行囊分类"
                :active-highlight="filter !== 'all'"
                @update:model-value="(val) => (filter = val as BagFilter)"
              />
              <button
                type="button"
                class="btn ghost xs bag-reset"
                data-testid="bag-reset"
                @click="resetBagFilters"
              >
                重置
              </button>
            </div>
          </div>
          <div
            v-if="bag.items.length"
            class="bag-items-layout"
            :class="{ 'is-list': !trayMode }"
            data-testid="bag-items-layout"
          >
            <div class="bag-tray-block">
              <figure
                ref="trayEl"
                class="bag-tray"
                data-testid="bag-tray"
                :data-mode="trayMode ? 'tray' : 'list'"
              >
                <img v-if="trayUrl" :src="trayUrl" alt="" aria-hidden="true" class="bag-tray-art" />
                <div v-if="shownItems.length" class="bag-tray-items">
                  <button
                    v-for="item in trayMode ? shownItems : selectedItem ? [selectedItem] : []"
                    :key="itemKey(item)"
                    type="button"
                    class="bag-tray-item"
                    :class="{ on: selectedKey === itemKey(item) }"
                    :data-testid="`bag-tray-${item.category}-${item.id}`"
                    @click="selectItem(item)"
                  >
                    <span class="bag-tray-icon" aria-hidden="true">
                      <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
                    </span>
                    <span class="bag-tray-name">{{ item.name }}</span>
                    <span class="bag-tray-count tnum">×{{ item.count }}</span>
                  </button>
                </div>
                <p v-if="!shownItems.length" class="note bag-tray-empty-note">此类暂空</p>
              </figure>
              <p class="note bag-tray-hint">
                {{
                  trayMode ? '点选玉盘器物查看详情与可用动作' : '玉盘承托选中器物，完整清单见右侧'
                }}
              </p>
            </div>

            <div v-if="!trayMode" class="bag-item-list" data-testid="bag-item-list">
              <button
                v-for="item in visibleBagList"
                :key="itemKey(item)"
                type="button"
                class="bag-list-row"
                :class="{ on: selectedKey === itemKey(item) }"
                :data-testid="`bag-item-${item.category}-${item.id}`"
                @click="selectItem(item)"
              >
                <span class="bag-list-icon" aria-hidden="true">
                  <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
                </span>
                <span class="bag-list-copy">
                  <b>{{ item.name }}</b>
                  <small>{{ categoryNames[item.category] }}</small>
                </span>
                <span class="tnum">×{{ item.count }}</span>
              </button>
              <button
                v-if="shownItems.length > 12 && !showMoreItems"
                type="button"
                class="btn ghost sm bag-list-more"
                @click="showMoreItems = true"
              >
                展开全部
              </button>
            </div>

            <section
              v-if="shownItems.length && selectedItem"
              class="bag-item-detail"
              data-testid="bag-item-detail"
            >
              <header class="bag-detail-head">
                <b>{{ selectedItem.name }}</b>
                <span class="wd-badge ink">{{ categoryNames[selectedItem.category] }}</span>
                <span class="tnum">×{{ selectedItem.count }}</span>
              </header>
              <p class="note">{{ selectedItem.description || '随身之物' }}</p>
              <button
                v-if="
                  selectedItem.category === 'talisman' &&
                  ['jinchuan', 'hanhuo'].includes(selectedItem.id)
                "
                type="button"
                class="btn ghost sm bag-detail-use"
                :disabled="!canAct"
                @click="
                  game.dispatch('world-action', { name: 'do_useart', args: [selectedItem.id] })
                "
              >
                使用
              </button>
            </section>
          </div>
          <div v-if="!shownItems.length && bag.items.length" class="modal-empty">
            <b>此类暂空</b>
            <p>他物或可一用。</p>
            <button type="button" class="modal-button ghost" @click="resetBagFilters">
              查看全部
            </button>
          </div>
          <EmptyState v-if="!bag.items.length" copy-key="empty.xingnang" art="ui_empty_bag">
            <b>行囊空空</b>
            <p>去坊市置办，或开炉炼一炉丹。</p>
          </EmptyState>
        </section>

        <section v-show="mode === 'skills'" class="bag-pane-card">
          <div class="bag-pane-head">
            <h3>装卸术法</h3>
            <span class="muted">已学 {{ arts.skills.length }} 门</span>
          </div>
          <div v-if="arts.skills.length" class="modal-action-list">
            <div v-for="art in arts.skills" :key="art.id" class="bag-action-row">
              <div class="bag-action-copy">
                <div class="bag-action-title">
                  <b>{{ art.name }}</b>
                  <span v-if="art.level" class="modal-tag">{{ art.level }}</span>
                </div>
                <p v-if="art.description" class="modal-description">{{ art.description }}</p>
              </div>
              <button
                type="button"
                class="btn sm bag-action-btn"
                :disabled="!canAct || !!art.action?.disabledReason"
                :title="art.action?.disabledReason"
                @click="run(art.action)"
              >
                {{ art.action?.disabledReason ?? art.action?.label ?? '暂不可用' }}
              </button>
            </div>
          </div>
          <p v-else class="modal-empty">尚未学会可装配的术法。</p>
        </section>

        <section v-show="mode === 'shentong'" class="bag-pane-card">
          <div class="bag-pane-head">
            <h3>装卸神通</h3>
            <span class="muted">已领悟 {{ arts.shentong.length }} 门</span>
          </div>
          <div v-if="arts.shentong.length" class="modal-action-list">
            <div v-for="art in arts.shentong" :key="art.id" class="bag-action-row">
              <div class="bag-action-copy">
                <div class="bag-action-title">
                  <b>{{ art.name }}</b>
                  <span class="modal-tag" :class="{ 'tag-active': art.equipped }">
                    {{ art.equipped ? '已装' : '未装' }}
                  </span>
                </div>
              </div>
              <button
                type="button"
                class="btn sm bag-action-btn"
                :disabled="!canAct || !!art.action?.disabledReason"
                @click="run(art.action)"
              >
                {{ art.action?.label ?? '暂不可用' }}
              </button>
            </div>
          </div>
          <p v-else class="modal-empty">尚未领悟神通。</p>
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.bag-notice {
  margin-bottom: 10px;
}
.bag-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.bag-stage {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 28%, var(--edge));
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow-1);
}
.bag-stage-hero {
  position: relative;
  flex: none;
  width: 100%;
  height: 152px;
  overflow: hidden;
  background: var(--paper2);
}
.bag-hero-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bag-hero-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(19, 23, 20, 0.24) 0%,
    rgba(19, 23, 20, 0.08) 42%,
    rgba(19, 23, 20, 0.78) 100%
  );
}
.bag-hero-balance {
  position: absolute;
  top: 9px;
  right: 9px;
  z-index: 1;
  padding: 2px 9px;
  border: 1px solid color-mix(in srgb, var(--panel-surface) 42%, var(--edge));
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
  backdrop-filter: blur(8px);
  color: var(--strong);
  font-size: 11.5px;
}
.bag-hero-balance b {
  color: color-mix(in srgb, var(--gold) 76%, var(--strong));
}
.bag-hero-copy {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 9px;
  z-index: 1;
}
.bag-hero-copy h3 {
  margin: 0;
  color: #f7f1e4;
  font-family: var(--font-title);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 3px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
}
.bag-hero-copy p {
  margin: 2px 0 0;
  color: rgba(247, 241, 228, 0.86);
  font-size: 11.5px;
}
.bag-stage-body {
  display: grid;
  gap: 11px;
  padding: 11px 12px 12px;
}
.bag-stage-block {
  display: grid;
  gap: 6px;
}
.bag-block-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.bag-block-head h4 {
  margin: 0;
  padding-left: 7px;
  border-left: 2.5px solid var(--jade-deep);
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 1px;
}
/* 器物展窗：纯图展示，不作文字卡片背景（方案 §三·3.2 降级使用）。 */
.bag-tray-window {
  margin: 0 0 10px;
  padding: 6px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--paper);
}
.bag-tray-window img {
  display: block;
  width: 100%;
  max-height: 120px;
  object-fit: contain;
}
.bag-slot-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}
.bag-slot {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 2px;
  aspect-ratio: 1;
  padding: 6px 4px;
  border: 1px dashed var(--edge);
  border-radius: 10px;
  background: var(--paper2);
  text-align: center;
}
.bag-slot.is-filled {
  border-style: solid;
  border-color: color-mix(in srgb, var(--gold) 44%, var(--jade));
  background: color-mix(in srgb, var(--jade) 6%, var(--panel-surface));
}
.bag-slot-label {
  position: absolute;
  top: 4px;
  left: 6px;
  color: var(--muted);
  font-size: 10px;
}
.bag-slot-glyph {
  color: color-mix(in srgb, var(--ink) 18%, transparent);
  font-family: var(--font-title);
  font-size: 24px;
  line-height: 1;
}
.bag-slot-empty {
  color: var(--muted);
  font-size: 10px;
}
.bag-slot-name {
  max-width: 100%;
  overflow: hidden;
  color: var(--strong);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-extra-equip {
  display: grid;
  gap: 5px;
}
.bag-extra-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
  font-size: 12px;
}
.bag-extra-row b {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-tray-chips {
  margin-top: 0;
}
.bag-tray-empty {
  margin: 0;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--paper2);
  font-size: 11.5px;
}
.bag-artifact-list {
  display: grid;
  gap: 6px;
}
.bag-artifact-row {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 6px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
}
.bag-artifact-thumb {
  width: 46px;
  height: 46px;
  border-radius: 6px;
  overflow: hidden;
}
.bag-artifact-thumb :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
}
.bag-artifact-copy {
  min-width: 0;
}
.bag-artifact-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.bag-artifact-head b {
  overflow: hidden;
  color: var(--strong);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-artifact-copy p {
  margin: 2px 0 0;
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-pane {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.bag-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bag-search {
  width: 124px;
  height: 27px;
  padding: 0 9px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--ink);
  font: inherit;
  font-size: 12px;
}
.bag-search:focus {
  outline: none;
  border-color: var(--jade);
  background: var(--panel-surface);
}
.bag-pane-card {
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow);
}
.bag-pane-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}
.bag-pane-head h3 {
  padding-left: 8px;
  border-left: 3px solid var(--jade-deep);
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 1.5px;
}
.bag-tile-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  max-height: clamp(260px, 50vh, 430px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.bag-pane-card .modal-action-list {
  max-height: clamp(260px, 50vh, 430px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.bag-tile {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 3px;
  min-width: 0;
  padding: 12px 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 10px;
  background: var(--paper);
  text-align: center;
  transition: border-color 140ms ease;
}
.bag-tile {
  cursor: pointer;
}
.bag-tile:hover,
.bag-tile.is-open {
  border-color: var(--jade);
}
.bag-tile.is-open .bag-tile-desc {
  white-space: normal;
  line-height: 1.45;
}
.bag-tile-count {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--paper2);
  border: 1px solid var(--edge-faint);
  color: var(--strong);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.55;
}
.bag-tile-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-bottom: 2px;
  border-radius: 10px;
  background: var(--paper2);
}
.bag-tile-name {
  max-width: 100%;
  overflow: hidden;
  color: var(--strong);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-tile-cat {
  color: var(--jade-deep);
  font-size: 10.5px;
}
.bag-tile-desc {
  max-width: 100%;
  margin: 0;
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-tile-use {
  margin-top: 4px;
  border-radius: 999px;
  padding: 1px 12px;
}
.bag-action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
}
.bag-action-copy {
  min-width: 0;
}
.bag-action-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.bag-action-copy .modal-description {
  margin-top: 3px;
  font-size: 12px;
}
.bag-action-btn {
  min-height: 28px;
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
}
@media (min-width: 880px) {
  .bag-split.is-split {
    grid-template-columns: minmax(264px, 300px) minmax(0, 1fr);
    gap: 14px;
  }
  .bag-split.is-split .bag-stage {
    position: sticky;
    top: 0;
    max-height: calc(100dvh - 156px);
  }
  .bag-split.is-split .bag-stage-hero {
    height: 164px;
  }
  .bag-split.is-split .bag-stage-body {
    overflow-y: auto;
  }
}
@media (max-width: 520px) {
  .bag-tile-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
/* B2：玉盘承托物图，物名与数量沿盘缘；说明与操作移出盘外。 */
.bag-reset {
  min-height: 27px;
  padding: 2px 8px;
}
.bag-items-layout {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.bag-tray-block {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.bag-tray {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 190px;
  margin: 0;
  padding: 14px;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.bag-tray-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 0.86;
  pointer-events: none;
}
.bag-tray-items {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px 14px;
  width: 100%;
}
.bag-tray-item {
  display: grid;
  justify-items: center;
  gap: 2px;
  width: 80px;
  padding: 4px 2px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.bag-tray-item.on,
.bag-tray-item:hover {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--paper) 74%, transparent);
}
.bag-tray-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--edge-faint);
  border-radius: 50%;
  background: color-mix(in srgb, var(--paper) 88%, transparent);
}
.bag-tray-name {
  max-width: 100%;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bag-tray-count {
  color: var(--muted);
  font-size: 10.5px;
}
.bag-tray-hint {
  margin: 0;
  font-size: 11.5px;
}
.bag-tray-empty-note {
  position: relative;
  z-index: 1;
  margin: 0;
}
.bag-item-list {
  display: grid;
  gap: 6px;
  align-content: start;
  max-height: 240px;
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.bag-list-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.bag-list-row.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 7%, var(--paper));
}
.bag-list-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
}
.bag-list-copy {
  display: grid;
  min-width: 0;
}
.bag-list-copy b {
  overflow-wrap: anywhere;
  font-size: 12.5px;
}
.bag-list-copy small {
  color: var(--muted);
  font-size: 10.5px;
}
.bag-item-detail {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow);
}
.bag-detail-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.bag-detail-head b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 1px;
}
.bag-detail-head .tnum {
  margin-left: auto;
  color: var(--muted);
}
.bag-item-detail p {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
}
.bag-detail-use {
  justify-self: start;
}
.bag-list-more {
  justify-self: start;
}
@media (min-width: 900px) {
  .bag-items-layout.is-list {
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  }
  .bag-items-layout.is-list .bag-item-detail {
    grid-column: 1 / -1;
  }
}
@media (max-width: 720px) {
  .bag-tray {
    min-height: 150px;
    padding: 10px;
  }
  .bag-tray-item {
    width: 68px;
  }
}
</style>
