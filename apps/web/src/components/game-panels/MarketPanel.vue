<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { escortOrderView, supplyNoticeBoardView, toLegacyView } from '@wendao/core';
import { btnLabel } from '../../copy';
import { npcDisplayName } from '../../content-name';
import { npcArtKey } from '../../plan-b-art';
import { usePlayNav } from '../../play-nav';
import { useGame } from '../../stores/game';
import { resolveUiBanner, resolveUiStage } from '../../ui-art';
import { sceneKey } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';
import EmptyState from '../ui/EmptyState.vue';
import ItemIcon from '../ItemIcon.vue';
import PlanBArt from '../PlanBArt.vue';
import type { MarketCategory, MarketModel, PanelAction } from '../panel-model';
import { formatCount, useExpandable } from './panel-utils';

type MarketFilter = MarketCategory | 'all';
type RailMode = 'all' | 'buy' | 'sell';
type BuyItem = MarketModel['buy'][number];
type SellItem = MarketModel['sell'][number];
type PreviewKey = { kind: 'buy'; id: string } | { kind: 'sell'; key: string };

const props = defineProps<{
  market: MarketModel;
  canAct: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
}>();

const game = useGame();
const playNav = usePlayNav();
const bannerUrl = computed(() => resolveUiBanner('ui_banner_fangshi'));
/** 坊市顶部轻横幅（ui_header_market_strip）：只压标题不盖货架（方案 §P1.3）。 */
const stripUrl = resolveUiStage('ui_header_market_strip');
const railMode = ref<RailMode>('all');
const selectedNpcId = ref<string | null>(null);
const selectedPreview = ref<PreviewKey | null>(null);
const detailOpen = ref(false);
const marketFilter = ref<MarketFilter>('all');
const buyQuery = ref('');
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

/** F4 坊市告示板：只读焦点层真实缺口，接单/交货走 D1 同一套承诺与履约结算。 */
const board = computed(() =>
  game.state
    ? supplyNoticeBoardView(toLegacyView(game.state), CONTENT)
    : { notices: [], activeOrder: null, hasMaterial: false, material: 0 },
);
/** 告示头图（D3 补图）：无单看告示墙，有单待交看谷口交货。 */
const noticeArt = computed(() =>
  sceneKey(board.value.activeOrder ? 'front_event_herb_deliver' : 'front_event_notice_board'),
);
function runSupply(name: string, slotId: string, mode?: 'pay' | 'favor'): void {
  if (!props.canAct) return;
  game.dispatch('world-action', { name, args: mode ? [slotId, mode] : [slotId] });
}
/** C3 真实护运：接单实扣药材，途中按纯规则逐次推进威胁并结算真实后果。 */
const escort = computed(() =>
  game.state ? escortOrderView(toLegacyView(game.state), CONTENT) : null,
);
function runEscort(name: string, args: unknown[] = []): void {
  if (!props.canAct) return;
  game.dispatch('world-action', { name, args });
}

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

const shownBuy = computed(() => {
  const byCat =
    marketFilter.value === 'all'
      ? props.market.buy
      : props.market.buy.filter((item) => item.category === marketFilter.value);
  const q = buyQuery.value.trim().toLowerCase();
  if (!q) return byCat;
  return byCat.filter(
    (item) =>
      item.name.toLowerCase().includes(q) || (item.description ?? '').toLowerCase().includes(q),
  );
});

const activeBuyPreview = computed<BuyItem | null>(() => {
  if (railMode.value === 'sell') return null;
  const preview = selectedPreview.value;
  if (preview?.kind === 'buy') {
    return shownBuy.value.find((item) => item.id === preview.id) ?? null;
  }
  if (preview?.kind === 'sell') return null;
  return shownBuy.value[0] ?? null;
});

const activeSellPreview = computed<SellItem | null>(() => {
  if (railMode.value === 'buy') return null;
  const preview = selectedPreview.value;
  if (preview?.kind === 'sell') {
    return props.market.sell.find((item) => `${item.category}:${item.id}` === preview.key) ?? null;
  }
  if (preview?.kind === 'buy') return null;
  if (railMode.value === 'all' && activeBuyPreview.value) return null;
  return props.market.sell[0] ?? null;
});

/** 用户已选定过货品，但筛选/售罄使其消失：不回落第一件，提示重新选择。 */
const lostPreview = computed(
  () => selectedPreview.value !== null && !activeBuyPreview.value && !activeSellPreview.value,
);

function setRail(mode: RailMode): void {
  railMode.value = mode;
  selectedPreview.value = null;
  detailOpen.value = false;
}

function buyAction(item: BuyItem): PanelAction {
  return {
    name: 'do_buy',
    args: [item.id],
    label: `购买${item.name}`,
    hint: '',
  };
}

function sellAction(item: SellItem): PanelAction {
  return {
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
  };
}
</script>

<template>
  <div class="gp-page mk-page">
    <header class="mk-stage-hero mk-page-hero">
      <img v-if="stripUrl" :src="stripUrl" alt="" class="mk-hero-strip" aria-hidden="true" />
      <img v-if="bannerUrl" :src="bannerUrl" alt="" class="mk-hero-img" aria-hidden="true" />
      <div class="mk-hero-scrim" aria-hidden="true" />
      <span class="play-frosted mk-hero-balance tnum">
        灵石 <b>{{ formatCount(market.stones) }}</b>
      </span>
      <div class="mk-hero-copy">
        <h3>坊市</h3>
        <p>明码标价 · 六成回收</p>
      </div>
    </header>

    <div class="mk-eave">
      <section class="mk-notices" aria-label="坊市告示板" data-testid="notice-board">
        <details>
          <summary class="mk-notices-summary" data-testid="notice-board-toggle">
            <b>坊市告示 · {{ board.notices.length }}</b>
            <span
              v-if="board.activeOrder && board.notices[0]"
              class="wd-badge gold"
              data-testid="notice-state"
            >
              履约中 · {{ board.notices[0].deadlineMonth }}月截止
            </span>
            <span v-else-if="board.notices[0]" class="note" data-testid="notice-state">
              {{ board.notices[0].title }} · {{ board.notices[0].deadlineMonth }}月截止
            </span>
            <span v-else class="note" data-testid="notice-state">眼下没有待办的委托</span>
            <span class="note mk-notices-mat">持有补气草 {{ board.material }} 株</span>
          </summary>
          <div class="mk-notices-body">
            <SceneImage
              v-if="board.notices.length && noticeArt"
              :asset-key="noticeArt"
              :alt="board.activeOrder ? '谷口交货' : '坊市告示墙'"
              class="mk-notice-art"
            />
            <article
              v-for="notice in board.notices"
              :key="notice.slotId"
              class="mk-notice"
              :data-testid="`notice-${notice.slotId}`"
            >
              <div class="mk-notice-head">
                <b>{{ notice.title }}</b>
                <span class="wd-badge ink">
                  {{ notice.have }}/{{ notice.need }} · {{ notice.deadlineMonth }}月截止
                </span>
              </div>
              <p class="mk-notice-desc">{{ notice.desc }}</p>
              <p class="mk-notice-meta note">
                {{ notice.buyerName || '谷口药师' }} · 每批 {{ notice.batch }} 株 · 酬
                {{ notice.reward }} 石
              </p>
              <div class="mk-notice-actions">
                <button
                  v-if="notice.active && notice.order === 'none'"
                  type="button"
                  class="btn sm"
                  :disabled="!canAct || !notice.canAccept"
                  :title="notice.acceptReason || undefined"
                  @click="runSupply('do_supply_accept', notice.slotId)"
                >
                  接单
                </button>
                <template v-else-if="notice.active && notice.order === 'accepted'">
                  <button
                    type="button"
                    class="btn sm"
                    :disabled="!canAct || !notice.canDeliver"
                    :title="notice.deliverReason || undefined"
                    @click="runSupply('do_supply_deliver', notice.slotId, 'pay')"
                  >
                    交货取酬 · +{{ notice.reward }}石
                  </button>
                  <button
                    type="button"
                    class="btn ghost sm"
                    :disabled="!canAct || !notice.canFavor"
                    :title="
                      notice.favorReason ||
                      `放弃 ${notice.reward} 石，换取${notice.buyerName || '买家'}一次照应`
                    "
                    :data-testid="`notice-favor-${notice.slotId}`"
                    @click="runSupply('do_supply_deliver', notice.slotId, 'favor')"
                  >
                    换照应
                  </button>
                  <button
                    type="button"
                    class="btn ghost sm"
                    :disabled="!canAct"
                    @click="runSupply('do_supply_abandon', notice.slotId)"
                  >
                    撤单
                  </button>
                </template>
                <template v-else-if="notice.active && notice.order === 'delivered'">
                  <button
                    type="button"
                    class="btn sm"
                    :disabled="!canAct || !notice.canDeliver"
                    :title="notice.deliverReason || undefined"
                    @click="runSupply('do_supply_deliver', notice.slotId, 'pay')"
                  >
                    再送取酬 · +{{ notice.reward }}石
                  </button>
                  <button
                    v-if="notice.canFavor"
                    type="button"
                    class="btn ghost sm"
                    :disabled="!canAct"
                    :title="`放弃 ${notice.reward} 石，换取${notice.buyerName || '买家'}一次照应`"
                    :data-testid="`notice-favor-${notice.slotId}`"
                    @click="runSupply('do_supply_deliver', notice.slotId, 'favor')"
                  >
                    换照应
                  </button>
                </template>
                <span v-else class="wd-badge jade">已收束</span>
              </div>
              <small
                v-if="notice.acceptReason || notice.deliverReason || notice.favorReason"
                class="note"
              >
                {{ notice.acceptReason || notice.deliverReason || notice.favorReason }}
              </small>
            </article>
          </div>
          <div v-if="escort" class="mk-notice-escort" data-testid="escort-order-panel">
            <p class="mk-notice-head">
              <span>护运委托 · {{ escort.title }}</span>
              <span class="wd-badge jade" data-testid="escort-status">{{
                escort.statusLabel
              }}</span>
            </p>
            <p class="mk-notice-desc">{{ escort.summary }}</p>
            <div class="mk-notice-actions">
              <button
                v-if="escort.status === 'available'"
                type="button"
                class="btn sm"
                data-testid="escort-accept"
                :disabled="!canAct || !escort.canAccept"
                :title="escort.acceptReason || undefined"
                @click="runEscort('do_escort_accept')"
              >
                接护运 · 扣 {{ escort.cargo }} 株 · 酬 {{ escort.reward }} 石
              </button>
              <template v-else-if="escort.status === 'ongoing'">
                <button
                  v-for="choice in escort.choices"
                  :key="choice.action"
                  type="button"
                  class="btn sm"
                  :class="{ ghost: choice.action === 'wait' }"
                  :data-testid="`escort-act-${choice.action}`"
                  :disabled="!canAct || !!choice.disabledReason"
                  :title="choice.disabledReason || choice.hint"
                  @click="runEscort('do_escort_act', [choice.action])"
                >
                  {{ choice.label }}
                </button>
              </template>
              <span v-else class="wd-badge jade">已结案</span>
            </div>
            <small v-if="escort.acceptReason" class="note">{{ escort.acceptReason }}</small>
          </div>
        </details>
      </section>

      <footer class="mk-stage-npcs">
        <template v-if="metNpcs.length">
          <span class="mk-npc-label">坊市熟人</span>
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
            <button type="button" class="btn ghost xs" @click="playNav.go('play/base/relations')">
              入人事 →
            </button>
          </div>
        </template>
        <p v-else class="note mk-npc-empty">暂未在坊市结识熟人。</p>
      </footer>
    </div>

    <div class="mk-work">
      <div class="mk-shelf">
        <nav class="mk-nav" aria-label="坊市功能">
          <button
            type="button"
            class="mk-nav-btn"
            :class="{ on: railMode === 'all' }"
            data-testid="market-rail-all"
            @click="setRail('all')"
          >
            全部
          </button>
          <button
            type="button"
            class="mk-nav-btn"
            :class="{ on: railMode === 'buy' }"
            data-testid="market-rail-buy"
            @click="setRail('buy')"
          >
            逛市
          </button>
          <button
            type="button"
            class="mk-nav-btn"
            :class="{ on: railMode === 'sell' }"
            data-testid="market-rail-sell"
            @click="setRail('sell')"
          >
            出售
          </button>
          <button
            type="button"
            class="mk-nav-btn mk-nav-link"
            data-testid="market-rail-auction"
            @click="playNav.go('play/craft/auction')"
          >
            拍卖 →
          </button>
        </nav>

        <section
          v-show="railMode !== 'sell'"
          class="play-card mk-section"
          aria-labelledby="gp-buy-title"
          data-testid="market-buy"
        >
          <header class="mk-section-head">
            <div class="play-kicker">
              <h4 id="gp-buy-title">购入</h4>
              <span class="wd-badge ink">{{ shownBuy.length }} 项</span>
            </div>
            <div class="mk-buy-tools">
              <input
                v-model="buyQuery"
                type="search"
                class="mk-search"
                placeholder="筛货名…"
                aria-label="筛选坊市货物"
              />
              <div class="gp-filters wd-chips" aria-label="购入分类">
                <button
                  v-for="item in marketFilters"
                  :key="item.id"
                  type="button"
                  class="tab wd-chip mk-filter-chip"
                  :data-testid="'market-filter-' + item.id"
                  :class="{ on: marketFilter === item.id }"
                  :aria-pressed="marketFilter === item.id"
                  @click="marketFilter = item.id"
                >
                  {{ item.label }}
                </button>
              </div>
            </div>
          </header>

          <div v-if="shownBuy.length" id="gp-buy-grid" class="mk-card-grid wd-itemgrid">
            <article
              v-for="item in visibleItems(shownBuy, 'market-buy')"
              :key="item.id"
              class="gp-card wd-item mk-item-card"
              :class="{ 'is-active': activeBuyPreview?.id === item.id }"
              :data-testid="'buy-card-' + item.id"
              @mouseenter="selectedPreview = { kind: 'buy', id: item.id }"
              @click="
                selectedPreview = { kind: 'buy', id: item.id };
                detailOpen = true;
              "
            >
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name" :title="item.name">{{ item.name }}</b>
                </div>
                <p
                  v-if="item.description"
                  class="gp-desc note mk-item-desc"
                  :title="item.description"
                >
                  {{ item.description }}
                </p>
                <div class="gp-card-foot wd-item-meta">
                  <span class="wd-item-count"
                    ><b>{{ formatCount(item.price) }}</b> 石</span
                  >
                  <span v-if="item.owned" class="note" :data-testid="'buy-owned-' + item.id"
                    >存 {{ item.owned }}</span
                  >
                </div>
                <button
                  class="gp-button btn"
                  type="button"
                  :data-testid="'buy-' + item.id"
                  :disabled="!canAct || !!item.disabledReason"
                  :title="item.disabledReason"
                  @click.stop="emit('run', buyAction(item))"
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
          <p v-if="!market.buy.length" class="gp-empty empty" data-testid="market-buy-empty">
            坊市今日无货。
          </p>
          <p v-else-if="!shownBuy.length" class="gp-empty empty" data-testid="market-buy-no-match">
            没有符合筛选的货品，换个关键词或分类。
          </p>
        </section>

        <section
          v-show="railMode !== 'buy'"
          class="play-card mk-section"
          aria-labelledby="gp-sell-title"
        >
          <header class="mk-section-head">
            <div class="play-kicker">
              <h4 id="gp-sell-title">出售行囊</h4>
              <span class="note">每次一件</span>
            </div>
            <span class="wd-badge ink">{{ market.sell.length }} 项</span>
          </header>

          <div v-if="market.sell.length" id="gp-sell-grid" class="mk-card-grid wd-itemgrid">
            <article
              v-for="item in visibleItems(market.sell, 'market-sell')"
              :key="`${item.category}:${item.id}`"
              class="gp-card wd-item mk-item-card"
              :class="{
                'is-active':
                  activeSellPreview?.id === item.id &&
                  activeSellPreview?.category === item.category,
              }"
              @mouseenter="selectedPreview = { kind: 'sell', key: `${item.category}:${item.id}` }"
              @click="
                selectedPreview = { kind: 'sell', key: `${item.category}:${item.id}` };
                detailOpen = true;
              "
            >
              <div class="wd-item-art" aria-hidden="true">
                <ItemIcon :id="item.id" :mark="item.name.slice(0, 1)" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name" :title="item.name">{{ item.name }}</b>
                </div>
                <p class="gp-desc note mk-item-desc">
                  {{ categoryNames[item.category] }} ×{{ item.count }}
                </p>
                <div class="gp-card-foot wd-item-meta">
                  <span class="wd-item-count"
                    >收 <b>{{ formatCount(item.unitPrice) }}</b> 石</span
                  >
                </div>
                <button
                  class="gp-button btn ghost"
                  type="button"
                  :disabled="!canAct || !!item.disabledReason"
                  :title="item.disabledReason"
                  @click.stop="emit('run', sellAction(item))"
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
          <EmptyState v-if="!market.sell.length" copy-key="empty.fangshi" class="mk-sell-empty">
            <p>行囊中没有可出售的物品。</p>
          </EmptyState>
        </section>
      </div>

      <aside
        class="mk-detail"
        :class="{ 'is-open': detailOpen }"
        aria-label="交易详情"
        data-testid="market-detail"
      >
        <header class="mk-detail-head">
          <b>交易详情</b>
          <button
            type="button"
            class="btn ghost sm mk-detail-close"
            data-testid="market-detail-close"
            @click="detailOpen = false"
          >
            关闭
          </button>
        </header>

        <section v-if="activeBuyPreview" class="mk-preview" aria-label="当前货品预览">
          <div class="mk-preview-head">
            <div class="mk-preview-icon" aria-hidden="true">
              <ItemIcon :id="activeBuyPreview.id" :mark="activeBuyPreview.name.slice(0, 1)" />
            </div>
            <div class="mk-preview-title">
              <b>{{ activeBuyPreview.name }}</b>
              <div class="mk-preview-tags">
                <span class="wd-badge ink">{{ categoryNames[activeBuyPreview.category] }}</span>
                <span v-if="activeBuyPreview.owned" class="wd-badge jade">
                  持有 {{ activeBuyPreview.owned }}
                </span>
              </div>
            </div>
          </div>
          <p class="mk-preview-desc note">
            {{ activeBuyPreview.description || '坊市常备货品，购入即入行囊。' }}
          </p>
          <div class="mk-preview-foot">
            <span class="mk-preview-price tnum">
              售价 <b>{{ formatCount(activeBuyPreview.price) }}</b> 灵石
            </span>
            <button
              type="button"
              class="btn sm mk-preview-cta"
              :disabled="!canAct || !!activeBuyPreview.disabledReason"
              :title="activeBuyPreview.disabledReason"
              @click="emit('run', buyAction(activeBuyPreview))"
            >
              {{ activeBuyPreview.disabledReason ?? btnLabel('btn.buy', '购入') }}
            </button>
          </div>
        </section>

        <section v-else-if="activeSellPreview" class="mk-preview" aria-label="当前出售预览">
          <div class="mk-preview-head">
            <div class="mk-preview-icon" aria-hidden="true">
              <ItemIcon :id="activeSellPreview.id" :mark="activeSellPreview.name.slice(0, 1)" />
            </div>
            <div class="mk-preview-title">
              <b>{{ activeSellPreview.name }}</b>
              <div class="mk-preview-tags">
                <span class="wd-badge ink">
                  {{ categoryNames[activeSellPreview.category] }} ×{{ activeSellPreview.count }}
                </span>
              </div>
            </div>
          </div>
          <p class="mk-preview-desc note">按坊市行情六成折算回收，每次售出一件。</p>
          <div class="mk-preview-foot">
            <span class="mk-preview-price tnum">
              回收 <b>{{ formatCount(activeSellPreview.unitPrice) }}</b> 灵石
            </span>
            <button
              type="button"
              class="btn ghost sm mk-preview-cta"
              :disabled="!canAct || !!activeSellPreview.disabledReason"
              :title="activeSellPreview.disabledReason"
              @click="emit('run', sellAction(activeSellPreview))"
            >
              {{ btnLabel('btn.sell', '出售') }}
            </button>
          </div>
        </section>

        <p v-else-if="lostPreview" class="note mk-preview-empty" data-testid="market-preview-lost">
          所选货品已不在当前筛选内，请重新选择。
        </p>
        <p v-else class="note mk-preview-empty">点选货架货品可在此查看细目。</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.mk-stage {
  justify-content: flex-start;
  background: var(--panel-surface);
}
/* 顶部轻横幅：76–88px，只压标题不盖货架原版排版（方案 §P1.3）。 */
.mk-hero-strip {
  position: absolute;
  inset: 0 0 auto 0;
  height: 84px;
  width: 100%;
  object-fit: cover;
  opacity: 0.5;
  pointer-events: none;
}
.mk-stage-hero {
  position: relative;
  flex: none;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--paper2);
}
.mk-hero-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mk-hero-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(19, 23, 20, 0.24) 0%,
    rgba(19, 23, 20, 0.08) 42%,
    rgba(19, 23, 20, 0.78) 100%
  );
}
.mk-hero-balance {
  position: absolute;
  top: 9px;
  right: 9px;
  z-index: 1;
  padding: 2px 9px;
  font-size: 11.5px;
}
.mk-hero-balance b {
  color: color-mix(in srgb, var(--gold) 76%, var(--strong));
}
.mk-hero-copy {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 10px;
  z-index: 1;
}
.mk-hero-copy h3 {
  margin: 0;
  color: #f7f1e4;
  font-family: var(--font-title);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 3px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
}
.mk-hero-copy p {
  margin: 2px 0 0;
  color: rgba(247, 241, 228, 0.86);
  font-size: 11.5px;
}
.mk-stage-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}
.mk-preview {
  display: grid;
  gap: 9px;
}
.mk-preview-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mk-preview-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 48px;
  height: 48px;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge));
  border-radius: 10px;
  background: var(--paper2);
}
.mk-preview-title {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.mk-preview-title b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 1px;
}
.mk-preview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.mk-preview-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.55;
}
.mk-preview-foot {
  display: grid;
  gap: 7px;
  padding-top: 8px;
  border-top: 1px dashed var(--edge-faint);
}
.mk-preview-price {
  font-size: 12.5px;
  color: var(--muted);
}
.mk-preview-price b {
  color: color-mix(in srgb, var(--gold) 74%, var(--strong));
  font-size: 15px;
}
.mk-preview-cta {
  width: 100%;
  min-height: 34px;
  border-radius: 999px;
}
.mk-preview-empty {
  margin: 0;
  font-size: 12px;
}
.mk-stage-npcs {
  margin-top: auto;
  display: grid;
  gap: 6px;
  padding: 9px 12px 11px;
  border-top: 1px solid var(--edge-faint);
  background: var(--paper2);
}
.mk-npc-label {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1.5px;
}
.mk-npc-strip {
  display: flex;
  gap: 7px;
  overflow-x: auto;
  padding: 2px 0;
}
.mk-npc-chip {
  flex: none;
  display: grid;
  justify-items: center;
  gap: 3px;
  padding: 4px 6px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--ink);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.mk-npc-chip.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 10%, var(--panel-surface));
}
.mk-npc-avatar :deep(.plan-b-art),
.mk-npc-avatar.plan-b-art {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
}
.mk-npc-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  font-size: 12px;
}
.mk-npc-empty {
  margin: 0;
  font-size: 11.5px;
}
.mk-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 4px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
}
.mk-nav-btn {
  min-height: 29px;
  padding: 3px 13px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
}
.mk-nav-btn:hover {
  color: var(--strong);
}
.mk-nav-btn.on {
  border-color: var(--jade-deep);
  background: var(--jade-deep);
  color: var(--button-ink, #fff);
  font-weight: 600;
}
.mk-nav-link {
  margin-left: auto;
  color: var(--jade-deep);
}
.mk-section {
  display: grid;
  gap: 10px;
}
.mk-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}
.mk-filter-chip {
  min-height: 26px;
  padding: 2px 10px;
  font-size: 12px;
}
.mk-buy-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.mk-search {
  width: 118px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--ink);
  font: inherit;
  font-size: 12px;
}
.mk-search:focus {
  outline: none;
  border-color: var(--jade);
  background: var(--panel-surface);
}
.mk-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
  gap: 8px;
  max-height: clamp(240px, 48vh, 420px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.mk-item-card {
  cursor: pointer;
  gap: 1px 8px !important;
  padding: 7px 9px !important;
  transition: border-color 140ms ease;
}
.mk-item-card :deep(.wd-item-art),
.mk-item-card .wd-item-art {
  width: 36px;
  height: 36px;
  flex-basis: 36px;
}
.mk-item-card.is-active {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 5%, var(--panel-surface));
}
.mk-item-card .wd-item-name {
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mk-item-desc {
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mk-sell-empty {
  padding: 12px;
}
.mk-notices {
  display: grid;
  gap: 8px;
  margin-bottom: 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 38%, var(--edge-faint));
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--gold) 6%, var(--panel-surface));
}
.mk-notices :deep(.mk-notice-art) {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--radius-soft);
  overflow: hidden;
}
.mk-notices-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.mk-notices-head b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 1px;
}
.mk-notices-head .note,
.mk-notice-meta {
  color: var(--muted);
  font-size: 11px;
}
.mk-notice-empty {
  margin: 0;
  padding: 6px 0;
}
.mk-notice {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.mk-notice-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mk-notice-head b {
  color: var(--strong);
  font-size: 13px;
}
.mk-notice-desc {
  margin: 0;
  color: var(--ink);
  font-size: 12px;
  line-height: 1.6;
}
.mk-notice-meta {
  margin: 0;
}
.mk-notice-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
/* B1 布局：顶部暮色横景 → 檐下告示/熟人 → 60% 货架 + 40% 交易详情。 */
.mk-page {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.mk-page-hero {
  position: relative;
  height: clamp(92px, 15vh, 136px);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 28%, var(--edge));
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.mk-eave {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 340px);
  gap: 10px;
  align-items: start;
  min-width: 0;
}
.mk-notices {
  margin-bottom: 0;
  padding: 8px 10px;
}
.mk-notices-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  list-style: none;
  cursor: pointer;
}
.mk-notices-summary::-webkit-details-marker {
  display: none;
}
.mk-notices-summary b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 1px;
}
.mk-notices-mat {
  margin-left: auto;
}
.mk-notices-body {
  display: grid;
  gap: 8px;
  margin-top: 8px;
}
.mk-notices .mk-notice-art {
  max-height: 96px;
  aspect-ratio: 16 / 4;
}
.mk-stage-npcs {
  margin-top: 0;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
}
.mk-work {
  display: grid;
  grid-template-columns: minmax(0, 60fr) minmax(0, 40fr);
  gap: 12px;
  align-items: start;
  min-width: 0;
}
.mk-shelf {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.mk-detail {
  position: sticky;
  top: 0;
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow);
}
.mk-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--strong);
  font-size: 13px;
}
.mk-detail-close {
  display: none;
}
.mk-detail .mk-preview-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mk-detail .mk-preview-cta {
  width: auto;
  min-width: 120px;
}
.mk-card-grid {
  grid-template-columns: minmax(0, 1fr);
  max-height: none;
  overflow: visible;
  padding-right: 0;
}
.mk-item-card .wd-item-name {
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
  text-overflow: clip;
}
.mk-item-desc {
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
  text-overflow: clip;
}
@media (max-width: 900px) {
  .mk-eave,
  .mk-work {
    grid-template-columns: minmax(0, 1fr);
  }
  .mk-detail {
    position: fixed;
    top: auto;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 60;
    max-height: 72vh;
    overflow-y: auto;
    border-radius: 14px 14px 0 0;
    transform: translateY(105%);
    transition: transform 180ms ease;
  }
  .mk-detail.is-open {
    transform: translateY(0);
  }
  .mk-detail-close {
    display: inline-flex;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mk-detail {
    transition: none;
  }
}
</style>
