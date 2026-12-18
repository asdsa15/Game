<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { auctionInfoView, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import InkIcon from './InkIcon.vue';
import ItemIcon from './ItemIcon.vue';
import SceneImage from './SceneImage.vue';

const game = useGame();
const expanded = ref<Record<string, boolean>>({});
/** B8：出价 3 键 → 倍率选择 + 单键出价。 */
const bidMul = ref<1 | 1.25 | 1.55>(1);
const consignTab = ref<'deposit' | 'consigned'>('deposit');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const info = computed(() => auctionInfoView(legacy.value, game.state?.meta.year ?? 387, CONTENT));
const floorKey = computed(() => legacy.value.aucFloor ?? 'mid');
const floorName = computed(
  () => ({ low: '保守', mid: '常价', high: '高价' })[String(floorKey.value)] ?? '常价',
);
function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}
function isExpanded(key: string): boolean {
  return expanded.value[key] === true;
}
function toggleExpanded(key: string): void {
  expanded.value[key] = !expanded.value[key];
}
function visibleItems<T>(items: readonly T[], key: string): T[] {
  return isExpanded(key) || items.length <= 8 ? [...items] : items.slice(0, 8);
}
onMounted(() => {
  if (info.value.open && !info.value.used && !legacy.value.aucLot) run('do_aucopen');
});
</script>

<template>
  <section class="auction-panel" aria-label="拍卖会面板" data-testid="auction-panel">
    <header class="auction-anchor panel">
      <span class="auction-anchor-mark" aria-hidden="true">
        <InkIcon name="authority" :size="26" />
      </span>
      <div>
        <h2>拍卖会</h2>
        <p class="note">三年一场，一人一场。寄售最多三件，成交抽一成；客籍拍品密封竞价。</p>
      </div>
      <span v-if="!info.open" class="wd-badge ink">今日无拍</span>
      <span v-else-if="info.used" class="wd-badge gold">本场已散场</span>
      <span v-else class="wd-badge jade">竞价中</span>
    </header>
    <SceneImage asset-key="front_ui_auction" alt="拍卖行" class="auction-banner" eager />
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="!info.open">
      <div class="empty">
        <b>今日无拍</b>
        <p>且待下一场。</p>
      </div>
    </template>
    <template v-else-if="info.used">
      <p class="empty">
        本场已散场。<span v-if="info.won">你携「{{ info.won }}」而去。</span>
      </p>
    </template>
    <template v-else>
      <section class="au-card wd-section au-floor">
        <header class="au-head wd-section-head">
          <div class="wd-section-heading">
            <h3>底价档</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge jade">{{ floorName }}</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div class="au-actions wd-actionbar-actions">
            <button
              v-for="(floor, key) in { low: '保守', mid: '常价', high: '高价' }"
              :key="key"
              type="button"
              class="tab wd-chip"
              :class="{ on: floorKey === key }"
              :disabled="!can('do_aucfloor')"
              :aria-pressed="floorKey === key"
              @click="run('do_aucfloor', [key])"
            >
              {{ floor }} ×{{ key === 'low' ? '0.9' : key === 'high' ? '1.6' : '1.2' }}
            </button>
          </div>
        </div>
      </section>
      <nav class="au-consign-tabs" aria-label="寄存清单切换">
        <button
          type="button"
          class="wd-chip au-consign-tab"
          :class="{ on: consignTab === 'deposit' }"
          :aria-pressed="consignTab === 'deposit'"
          data-testid="auction-tab-deposit"
          @click="consignTab = 'deposit'"
        >
          寄存
        </button>
        <button
          type="button"
          class="wd-chip au-consign-tab"
          :class="{ on: consignTab === 'consigned' }"
          :aria-pressed="consignTab === 'consigned'"
          data-testid="auction-tab-consigned"
          @click="consignTab = 'consigned'"
        >
          已寄存
          <span class="wd-badge ink" data-testid="auction-count"
            >{{ info.consigned.length }}/3</span
          >
        </button>
      </nav>

      <section v-show="consignTab === 'consigned'" class="au-card wd-section au-consigned">
        <header class="au-head wd-section-head">
          <div class="wd-section-heading">
            <h3>已寄存</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ info.consigned.length }}/3</span>
          </div>
        </header>
        <div class="wd-section-body">
          <ul v-if="info.consigned.length" class="au-item-grid wd-itemgrid">
            <li v-for="(item, index) in info.consigned" :key="index" class="wd-item">
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon
                  :id="String(item.id ?? '')"
                  :mark="String(item.name ?? '物').slice(0, 1)"
                />
              </div>
              <div class="wd-item-copy">
                <div class="au-item-head">
                  <b class="wd-item-name">{{ item.name }}</b>
                  <span class="wd-badge gold">
                    底价 {{ Math.round(Number(item.base) * Number(item.qMul) * info.floor.mul) }}
                  </span>
                </div>
                <button
                  type="button"
                  class="btn ghost sm"
                  :disabled="!can('do_aucdel')"
                  @click="run('do_aucdel', [index])"
                >
                  撤下
                </button>
              </div>
            </li>
          </ul>
        </div>
      </section>
      <section
        v-if="info.consigned.length < 3"
        v-show="consignTab === 'deposit'"
        class="au-card wd-section au-deposit"
      >
        <header class="au-head wd-section-head">
          <div class="wd-section-heading">
            <h3>可寄存</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ info.candidates.length }} 项</span>
          </div>
        </header>
        <div class="wd-section-body">
          <ul
            v-if="info.candidates.length"
            id="au-candidates-grid"
            class="au-item-grid wd-itemgrid"
          >
            <li
              v-for="item in visibleItems(info.candidates, 'auction-candidates')"
              :key="`${item.kind}:${item.id}:${item.q}`"
              class="wd-item"
            >
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon
                  :id="String(item.id ?? '')"
                  :mark="String(item.name ?? '物').slice(0, 1)"
                />
              </div>
              <div class="wd-item-copy">
                <div class="au-item-head">
                  <b class="wd-item-name">{{ item.name }}</b>
                  <span class="wd-badge ink">{{ item.q }} ×{{ item.n }}</span>
                </div>
                <button
                  type="button"
                  class="btn ghost sm"
                  data-testid="auction-deposit"
                  :disabled="!can('do_aucadd')"
                  @click="run('do_aucadd', [item.kind, item.id, item.q])"
                >
                  寄存
                </button>
              </div>
            </li>
          </ul>
          <div v-if="info.candidates.length > 8" class="au-disclosure">
            <button
              class="au-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('auction-candidates')"
              aria-controls="au-candidates-grid"
              @click="toggleExpanded('auction-candidates')"
            >
              {{ isExpanded('auction-candidates') ? '收起' : '展开全部' }}
            </button>
          </div>
          <p v-if="!info.candidates.length" class="note">暂无单价 100 石以上的可拍物品。</p>
        </div>
      </section>
      <section class="au-card wd-section au-lot">
        <header class="au-head wd-section-head">
          <div class="wd-section-heading">
            <h3>客籍拍品 · {{ info.lot.name }}</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge gold">客籍</span>
          </div>
        </header>
        <div class="wd-section-body">
          <p>{{ info.lot.desc }}</p>
          <p class="ok">起拍 {{ info.lot.base }} 石 · {{ info.lot.eff }}</p>
          <div class="au-actions wd-actionbar-actions">
            <div class="au-mul-chips" role="radiogroup" aria-label="出价倍率">
              <button
                v-for="mul in [1, 1.25, 1.55] as const"
                :key="mul"
                type="button"
                class="tab wd-chip"
                :class="{ on: bidMul === mul }"
                :disabled="!can('do_aucbid')"
                role="radio"
                :aria-checked="bidMul === mul"
                @click="bidMul = mul"
              >
                ×{{ mul }}
              </button>
            </div>
            <button
              type="button"
              class="btn"
              :disabled="!can('do_aucbid')"
              @click="run('do_aucbid', [Math.round(info.lot.base * bidMul)])"
            >
              出价 {{ Math.round(info.lot.base * bidMul) }} 石
            </button>
          </div>
        </div>
      </section>
      <button
        type="button"
        class="au-start btn"
        :disabled="!can('do_aucgo')"
        @click="run('do_aucgo')"
      >
        开拍并散场
      </button>
    </template>
  </section>
</template>

<style scoped>
.auction-panel {
  min-width: 0;
}
.auction-banner {
  margin-top: 12px;
}
.auction-anchor {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}
.auction-anchor-mark {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.auction-anchor h2,
.au-card h3 {
  margin: 0;
}
.auction-anchor p,
.au-card p {
  margin: 4px 0 0;
}
.au-card {
  min-width: 0;
  margin-top: 16px;
}
.wd-section-head {
  align-items: center;
  flex-wrap: wrap;
}
.wd-section-heading {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.wd-section-head-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.wd-section-body {
  padding: 14px 16px 16px;
}
.au-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
/* B8：倍率 chips 与出价单键并排。 */
.au-mul-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.au-item-grid {
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.wd-item {
  min-width: 0;
  padding: 12px;
}
.wd-item-art {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.wd-item-copy {
  display: grid;
  min-width: 0;
  gap: 6px;
}
.au-item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wd-item-name {
  overflow-wrap: anywhere;
}
.au-start {
  width: auto;
  min-width: 120px;
  max-width: 240px;
  margin-top: 12px;
}
.au-disclosure {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.au-disclosure-button {
  width: auto;
  min-width: 96px;
}
@media (max-width: 680px) {
  .au-item-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (max-width: 560px) {
  .auction-anchor {
    align-items: flex-start;
    flex-wrap: wrap;
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .au-actions button,
  .au-disclosure-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .auction-panel,
  .auction-panel .panel,
  .auction-panel .tab,
  .auction-panel .btn {
    animation: none;
    transition: none;
  }
}
/* B1：底价档与客籍拍品同屏；寄存/已寄存切换。 */
.auction-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  grid-auto-flow: row dense;
  gap: 12px;
  align-items: start;
}
.auction-anchor,
.auction-banner,
.auction-panel > .err,
.auction-panel > .empty,
.au-consign-tabs,
.au-start {
  grid-column: 1 / -1;
}
.au-floor {
  grid-column: 1;
  grid-row: auto;
  margin-top: 0;
}
.au-lot {
  grid-column: 2;
  margin-top: 0;
}
.au-consign-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: 4px;
}
.au-consign-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 3px 12px;
  cursor: pointer;
}
.au-consign-tab.on {
  border-color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 14%, var(--panel-surface));
  color: var(--jade-deep);
  font-weight: 600;
}
.au-consigned,
.au-deposit {
  grid-column: 1 / -1;
  margin-top: 0;
}
.au-start {
  margin-top: 0;
}
@media (max-width: 760px) {
  .auction-panel {
    grid-template-columns: minmax(0, 1fr);
  }
  .au-floor,
  .au-lot {
    grid-column: 1;
  }
}
</style>
