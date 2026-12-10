<script setup lang="ts">
import { computed, ref } from 'vue';
import { btnLabel } from '../../copy';
import EmptyState from '../ui/EmptyState.vue';
import ItemIcon from '../ItemIcon.vue';
import type { MarketCategory, MarketModel, PanelAction } from '../panel-model';
import { formatCount, useExpandable } from './panel-utils';

type MarketFilter = MarketCategory | 'all';

const props = defineProps<{
  market: MarketModel;
  canAct: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
}>();

const marketFilter = ref<MarketFilter>('all');
const { isExpanded, toggleExpanded, visibleItems } = useExpandable();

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
  <div class="gp-page">
    <header class="gp-heading">
      <div>
        <h3>坊市</h3>
        <p class="note">明码标价，卖出按基准价六成折算。</p>
      </div>
      <span class="gp-balance"
        >灵石 <b class="wd-badge gold">{{ formatCount(market.stones) }}</b></span
      >
    </header>

    <section class="gp-section wd-section" aria-labelledby="gp-buy-title" data-testid="market-buy">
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

    <section class="gp-section wd-section" aria-labelledby="gp-sell-title">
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
</template>
