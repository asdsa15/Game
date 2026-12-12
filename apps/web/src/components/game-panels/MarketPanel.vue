<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { btnLabel } from '../../copy';
import { npcDisplayName } from '../../content-name';
import { npcArtKey } from '../../plan-b-art';
import { usePlayNav } from '../../play-nav';
import { useGame } from '../../stores/game';
import EmptyState from '../ui/EmptyState.vue';
import ItemIcon from '../ItemIcon.vue';
import PlanBArt from '../PlanBArt.vue';
import type { MarketCategory, MarketModel, PanelAction } from '../panel-model';
import { formatCount, useExpandable } from './panel-utils';

type MarketFilter = MarketCategory | 'all';
type RailMode = 'all' | 'buy' | 'sell';

const props = defineProps<{
  market: MarketModel;
  canAct: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
}>();

const game = useGame();
const playNav = usePlayNav();
const railMode = ref<RailMode>('all');
const selectedNpcId = ref<string | null>(null);
const marketFilter = ref<MarketFilter>('all');
const { isExpanded, toggleExpanded, visibleItems } = useExpandable();

const metNpcs = computed(() => {
  const legacy = game.state ? toLegacyView(game.state) : {};
  const npcs =
    legacy.npcs && typeof legacy.npcs === 'object' && !Array.isArray(legacy.npcs)
      ? (legacy.npcs as Record<string, Record<string, unknown>>)
      : {};
  return Object.entries(npcs)
    .filter(([, row]) => Boolean(row?.met))
    .map(([id, row]) => ({
      id,
      name: npcDisplayName(row.name),
      fav: Math.round(Number(row.fav ?? 0)),
      artKey: npcArtKey(id),
    }));
});
const selectedNpc = computed(() => metNpcs.value.find((n) => n.id === selectedNpcId.value) ?? null);

const marketFilters: { id: MarketFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pill', label: '丹药' },
  { id: 'tal', label: '符箓' },
  { id: 'mat', label: '材料' },
];
const categoryNames: Record<MarketCategory | 'item', string> = {
  pill: '丹药',
  tal: '符箓',
  mat: '材料',
  item: '杂物',
};

const shownBuy = computed(() =>
  marketFilter.value === 'all'
    ? props.market.buy
    : props.market.buy.filter((item) => item.category === marketFilter.value),
);
</script>

<template>
  <div class="gp-page mk-shell">
    <nav class="mk-rail" aria-label="坊市功能">
      <button
        type="button"
        class="mk-rail-btn"
        :class="{ on: railMode === 'all' }"
        data-testid="market-rail-all"
        @click="railMode = 'all'"
      >
        全部
      </button>
      <button
        type="button"
        class="mk-rail-btn"
        :class="{ on: railMode === 'buy' }"
        data-testid="market-rail-buy"
        @click="railMode = 'buy'"
      >
        逛市
      </button>
      <button
        type="button"
        class="mk-rail-btn"
        :class="{ on: railMode === 'sell' }"
        data-testid="market-rail-sell"
        @click="railMode = 'sell'"
      >
        出售
      </button>
      <button
        type="button"
        class="mk-rail-btn mk-rail-link"
        data-testid="market-rail-auction"
        @click="playNav.go('play/craft/auction')"
      >
        拍卖 →
      </button>
    </nav>

    <div class="mk-main">
      <header class="gp-heading mk-head">
        <div class="mk-head-title">
          <h3>坊市</h3>
          <span class="wd-badge ink">明码标价 · 六成回收</span>
        </div>
        <span class="gp-balance"
          >灵石 <b class="wd-badge gold">{{ formatCount(market.stones) }}</b></span
        >
      </header>

      <div v-if="metNpcs.length" class="mk-npc-block">
        <div class="mk-npc-strip" role="list" aria-label="坊市熟人">
          <button
            v-for="npc in metNpcs"
            :key="npc.id"
            type="button"
            role="listitem"
            class="mk-npc-chip"
            :class="{ on: selectedNpcId === npc.id }"
            @click="selectedNpcId = selectedNpcId === npc.id ? null : npc.id"
          >
            <PlanBArt :art-key="npc.artKey" :label="npc.name" size="sm" class="mk-npc-avatar" />
            <span>{{ npc.name }}</span>
          </button>
        </div>
        <div v-if="selectedNpc" class="mk-npc-card">
          <span>
            <b>{{ selectedNpc.name }}</b> · 好感 {{ selectedNpc.fav }}
          </span>
          <button type="button" class="btn ghost sm" @click="playNav.go('play/base/relations')">
            入人事 →
          </button>
        </div>
      </div>

      <section
        v-show="railMode !== 'sell'"
        class="gp-section wd-section"
        aria-labelledby="gp-buy-title"
        data-testid="market-buy"
      >
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-buy-title">购入</h4>
          </div>
          <div class="gp-filters wd-chips" aria-label="购入分类">
            <button
              v-for="item in marketFilters"
              :key="item.id"
              type="button"
              class="tab wd-chip"
              :data-testid="'market-filter-' + item.id"
              :class="{ on: marketFilter === item.id }"
              :aria-pressed="marketFilter === item.id"
              @click="marketFilter = item.id"
            >
              {{ item.label }}
            </button>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ shownBuy.length }} 项</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="shownBuy.length" id="gp-buy-grid" class="gp-card-grid wd-itemgrid">
            <article
              v-for="item in visibleItems(shownBuy, 'market-buy')"
              :key="item.id"
              class="gp-card wd-item"
              :data-testid="'buy-card-' + item.id"
            >
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name">{{ item.name }}</b>
                  <span class="wd-item-tags">
                    <span class="wd-badge ink">{{ categoryNames[item.category] }}</span>
                  </span>
                </div>
                <p v-if="item.description" class="gp-desc note">{{ item.description }}</p>
                <p v-else class="gp-desc note">暂无说明</p>
                <div class="gp-card-foot wd-item-meta">
                  <span class="wd-item-count"
                    >售价 <b>{{ formatCount(item.price) }}</b> 灵石</span
                  >
                  <span v-if="item.owned" class="note">持有 {{ item.owned }}</span>
                </div>
                <button
                  class="gp-button btn"
                  type="button"
                  :data-testid="'buy-' + item.id"
                  :disabled="!canAct || !!item.disabledReason"
                  :title="item.disabledReason"
                  @click="
                    emit('run', {
                      name: 'do_buy',
                      args: [item.id],
                      label: `购买${item.name}`,
                      hint: '',
                    })
                  "
                >
                  {{ item.disabledReason ?? btnLabel('btn.buy', '购入') }}
                </button>
              </div>
            </article>
          </div>
          <div v-if="shownBuy.length > 8" class="gp-disclosure">
            <button
              class="gp-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('market-buy')"
              aria-controls="gp-buy-grid"
              @click="toggleExpanded('market-buy')"
            >
              {{ isExpanded('market-buy') ? '收起' : '展开全部' }}
            </button>
          </div>
          <p v-if="!shownBuy.length" class="gp-empty empty">此类货物暂未上架。</p>
        </div>
      </section>

      <section
        v-show="railMode !== 'buy'"
        class="gp-section wd-section"
        aria-labelledby="gp-sell-title"
      >
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-sell-title">出售行囊</h4>
            <span class="note">每次一件</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ market.sell.length }} 项</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="market.sell.length" id="gp-sell-grid" class="gp-card-grid wd-itemgrid">
            <article
              v-for="item in visibleItems(market.sell, 'market-sell')"
              :key="`${item.category}:${item.id}`"
              class="gp-card wd-item"
            >
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name">{{ item.name }}</b>
                  <span class="wd-item-tags">
                    <span class="wd-badge ink"
                      >{{ categoryNames[item.category] }} ×{{ item.count }}</span
                    >
                  </span>
                </div>
                <div class="gp-card-foot wd-item-meta">
                  <span class="wd-item-count"
                    >回收 <b>{{ formatCount(item.unitPrice) }}</b> 灵石</span
                  >
                </div>
                <button
                  class="gp-button btn ghost"
                  type="button"
                  :disabled="!canAct || !!item.disabledReason"
                  :title="item.disabledReason"
                  @click="
                    emit('run', {
                      name:
                        item.category === 'pill'
                          ? 'do_selldan'
                          : item.category === 'tal'
                            ? 'do_selltal'
                            : item.category === 'mat'
                              ? 'do_sellmat'
                              : 'do_sellitem',
                      args: [item.id],
                      label: `出售${item.name}`,
                      hint: '',
                    })
                  "
                >
                  {{ btnLabel('btn.sell', '出售') }}
                </button>
              </div>
            </article>
          </div>
          <div v-if="market.sell.length > 8" class="gp-disclosure">
            <button
              class="gp-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('market-sell')"
              aria-controls="gp-sell-grid"
              @click="toggleExpanded('market-sell')"
            >
              {{ isExpanded('market-sell') ? '收起' : '展开全部' }}
            </button>
          </div>
          <EmptyState v-if="!market.sell.length" copy-key="empty.fangshi">
            <p>行囊中没有可出售的物品。</p>
          </EmptyState>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.mk-shell {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  align-items: start;
  gap: 12px;
}
.mk-rail {
  position: sticky;
  top: 8px;
  display: grid;
  gap: 6px;
  padding: 8px 6px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.mk-rail-btn {
  padding: 8px 6px;
  border: 1px solid transparent;
  border-radius: var(--radius-soft);
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  text-align: center;
}
.mk-rail-btn:hover {
  border-color: var(--edge);
}
.mk-rail-btn.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 12%, var(--paper));
  color: var(--jade-deep);
  font-weight: 600;
}
.mk-rail-link {
  border-top: 1px dashed var(--edge-faint);
  color: var(--jade-deep);
}
.mk-main {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.mk-head {
  margin-bottom: 0;
}
.mk-head-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.mk-npc-block {
  display: grid;
  gap: 6px;
}
.mk-npc-strip {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 2px;
}
.mk-npc-chip {
  flex: none;
  display: grid;
  justify-items: center;
  gap: 3px;
  padding: 5px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  color: var(--ink);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.mk-npc-chip.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper));
}
.mk-npc-avatar :deep(.plan-b-art),
.mk-npc-avatar.plan-b-art {
  width: 36px;
  height: 36px;
}
.mk-npc-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  font-size: 12.5px;
}
@media (max-width: 720px) {
  .mk-shell {
    grid-template-columns: minmax(0, 1fr);
  }
  .mk-rail {
    position: static;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .mk-rail-link {
    border-top: 0;
    border-left: 1px dashed var(--edge-faint);
  }
}
</style>
