<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { runtimeContent as CONTENT } from '@wendao/content';
import { useGame } from '../stores/game';
import { btnLabel, microNotice } from '../copy';
import EmptyState from './ui/EmptyState.vue';
import FurnaceAnimation from './FurnaceAnimation.vue';
import InkIcon, { type InkIconName } from './InkIcon.vue';
import ItemIcon from './ItemIcon.vue';
import SceneImage from './SceneImage.vue';
import {
  buildCraftModel,
  buildMarketModel,
  buildSectModel,
  type MarketCategory,
  type PanelAction,
} from './panel-model';
import {
  craftArtBannerKey,
  craftProductSceneKey,
  sectDirectionSceneKey,
  sectEmblemSceneKey,
  type SceneAssetKey,
} from '../scene-assets';

type PanelTab = 'market' | 'craft' | 'sect';
type MarketFilter = MarketCategory | 'all';

const props = withDefaults(
  defineProps<{
    /** 只渲染这几页：炼艺留坊市+四艺，据点宗门单页不渲染子芯片。 */
    only?: readonly PanelTab[];
  }>(),
  { only: undefined },
);

const game = useGame();
const marketFilter = ref<MarketFilter>('all');
const craftArt = ref('dan');
const furnaceOpen = ref(false);
const expanded = ref<Record<string, boolean>>({});
let furnaceTimer: ReturnType<typeof setTimeout> | null = null;

const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const market = computed(() => buildMarketModel(legacy.value));
const craft = computed(() => buildCraftModel(legacy.value));
const sect = computed(() => buildSectModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
/** S37：丹方 tier（黄/玄/地）→ 品阶色点，只映射内容表真实值。 */
const BOOK_TIER_DOTS: Record<string, string> = {
  huang: 'tier-common',
  xuan: 'tier-good',
  di: 'tier-rare',
};
function bookTierDot(tier: unknown): string {
  return BOOK_TIER_DOTS[String(tier ?? '')] ?? 'tier-common';
}
const shownBuy = computed(() =>
  marketFilter.value === 'all'
    ? market.value.buy
    : market.value.buy.filter((item) => item.category === marketFilter.value),
);
const activeArt = computed(
  () => craft.value.arts.find((art) => art.id === craftArt.value) ?? craft.value.arts[0],
);
// F18 接线：四艺主图（CRAFT_ARTS.id → front_craft_* banner）。
const activeArtBanner = computed<SceneAssetKey | null>(() =>
  activeArt.value ? craftArtBannerKey(activeArt.value.id) : null,
);
// 配方产物插画（artId + tier → front_craft_{pill,tool,talisman}_{1..3}）。
// P2：宗门横幅按殿位取方位图（四殿 → 东南西北，未知落中枢）。
function hallIndexOf(name: string): number {
  const sect = CONTENT.SECT as { halls?: unknown } | undefined;
  const halls = Array.isArray(sect?.halls) ? (sect!.halls as string[]) : [];
  return halls.indexOf(name);
}
const sectBanner = computed<SceneAssetKey>(() =>
  sectDirectionSceneKey(hallIndexOf(String(sect.value.hallName ?? ''))),
);
const sectEmblem = computed<SceneAssetKey>(() =>
  sectEmblemSceneKey(hallIndexOf(String(sect.value.hallName ?? ''))),
);
const allTabs: { id: PanelTab; label: string }[] = [
  { id: 'market', label: '坊市' },
  { id: 'craft', label: '四艺' },
  { id: 'sect', label: '宗门' },
];
const tabs = computed(() =>
  props.only ? allTabs.filter((item) => props.only?.includes(item.id)) : allTabs,
);
const tab = ref<PanelTab>((tabs.value[0]?.id ?? 'market') as PanelTab);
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

function format(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}

function marketIcon(category: MarketCategory | 'item'): InkIconName {
  if (category === 'pill') return 'pill';
  if (category === 'tal') return 'talisman';
  if (category === 'mat') return 'gather';
  return 'bag';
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

/** B9：采集趟数步进，每点独立计数；拉到上限即「采尽本月」（do_gather max）。 */
const GATHER_MAX = 5;
const gatherCounts = ref<Record<string, number>>({});
const gatherMax = GATHER_MAX;
function gatherCount(spotId: string): number {
  return Math.min(GATHER_MAX, Math.max(1, gatherCounts.value[spotId] ?? 1));
}
function setGatherCount(spotId: string, value: number): void {
  gatherCounts.value[spotId] = Math.min(GATHER_MAX, Math.max(1, Math.trunc(value) || 1));
}
function runGather(spot: { id: string; action: PanelAction | null }): void {
  if (!spot.action || !canAct.value) return;
  const count = gatherCount(spot.id);
  const args = count >= GATHER_MAX ? [spot.id, 'max'] : [spot.id, count];
  game.dispatch('world-action', { name: spot.action.name, args: args as unknown[] });
}

onBeforeUnmount(() => {
  if (furnaceTimer) clearTimeout(furnaceTimer);
});
</script>

<template>
  <section class="game-panels" aria-label="玩法面板">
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

    <p v-if="game.error" class="gp-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="gp-message ok" role="status">
      {{ microNotice(game.notice) }}
    </p>
    <p v-if="!canAct" class="gp-message note">当前阶段不可执行世界动作。</p>

    <div v-if="tab === 'market'" class="gp-page">
      <header class="gp-heading">
        <div>
          <h3>坊市</h3>
          <p class="note">明码标价，卖出按基准价六成折算。</p>
        </div>
        <span class="gp-balance"
          >灵石 <b class="wd-badge gold">{{ format(market.stones) }}</b></span
        >
      </header>

      <section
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
                    >售价 <b>{{ format(item.price) }}</b> 灵石</span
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
                    run({ name: 'do_buy', args: [item.id], label: `购买${item.name}`, hint: '' })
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
                    >回收 <b>{{ format(item.unitPrice) }}</b> 灵石</span
                  >
                </div>
                <button
                  class="gp-button btn ghost"
                  type="button"
                  :disabled="!canAct || !!item.disabledReason"
                  :title="item.disabledReason"
                  @click="
                    run({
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

    <div v-else-if="tab === 'craft'" class="gp-page">
      <header class="gp-heading">
        <div>
          <h3>四艺</h3>
          <p class="note">研习技艺、开炉制作；每次制作推进一月。</p>
        </div>
        <div class="gp-furnace-wrap">
          <button
            class="gp-furnace btn ghost"
            type="button"
            data-testid="craft-furnace"
            :aria-pressed="furnaceOpen"
            :aria-label="furnaceOpen ? '合上炼炉' : '打开炼炉'"
            @click="furnaceOpen = !furnaceOpen"
          >
            <FurnaceAnimation :open="furnaceOpen" />
            <span>{{ furnaceOpen ? '合炉' : '开炉' }}</span>
          </button>
        </div>
        <span class="gp-balance"
          >灵石 <b class="wd-badge gold">{{ format(market.stones) }}</b></span
        >
      </header>

      <div v-if="craft.arts.length" class="gp-art-grid">
        <button
          v-for="art in craft.arts"
          :key="art.id"
          type="button"
          class="gp-art-card panel tab"
          :class="{ on: activeArt?.id === art.id }"
          :aria-pressed="activeArt?.id === art.id"
          @click="craftArt = art.id"
        >
          <b>{{ art.name }}</b>
          <span>{{ art.level }} 级</span>
          <small>{{ art.experience }} / {{ art.nextNeed ?? '圆满' }} 技艺</small>
        </button>
      </div>
      <p v-else class="gp-empty empty">技艺内容尚未载入。</p>

      <!-- F18 接线：当前四艺主图（炼丹/炼器/制符/阵法）。 -->
      <div v-if="activeArtBanner" class="gp-art-banner" aria-hidden="true">
        <SceneImage :asset-key="activeArtBanner" :alt="`${activeArt?.name ?? '四艺'}横幅`" eager />
      </div>

      <template v-if="activeArt">
        <section class="gp-section wd-section">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4>{{ activeArt.name }} · {{ activeArt.level }} 级</h4>
              <span class="note"
                >技艺 {{ activeArt.experience }} / {{ activeArt.nextNeed ?? '圆满' }}</span
              >
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge jade">{{ activeArt.recipes.length }} 方</span>
            </div>
          </header>
          <div class="wd-section-body">
            <p class="note">
              {{ activeArt.description }}
              <span v-if="activeArt.statName">
                · {{ activeArt.statName }} {{ activeArt.statValue }}
              </span>
            </p>

            <h5 class="gp-subtitle">
              制作
              <span class="wd-badge ink">{{ activeArt.recipes.length }}</span>
            </h5>
            <div
              v-if="activeArt.recipes.length"
              :id="`gp-recipes-${activeArt.id}`"
              class="gp-recipe-list wd-itemgrid"
            >
              <article
                v-for="recipe in visibleItems(activeArt.recipes, `craft-recipes-${activeArt.id}`)"
                :key="recipe.id"
                class="gp-recipe wd-item"
              >
                <div class="wd-item-art" aria-hidden="true">
                  <SceneImage
                    v-if="craftProductSceneKey(activeArt.id, recipe.tier)"
                    :asset-key="craftProductSceneKey(activeArt.id, recipe.tier)!"
                    :alt="`${recipe.name}产物图`"
                  />
                  <ItemIcon v-else :id="recipe.id" :mark="recipe.name.slice(0, 1)" />
                </div>
                <div class="wd-item-copy">
                  <div class="gp-card-title wd-item-heading">
                    <b class="wd-item-name">{{ recipe.name }}</b>
                    <span class="wd-item-tags">
                      <span class="wd-badge gold">参考 {{ recipe.level }} 级</span>
                    </span>
                  </div>
                  <p v-if="recipe.description" class="gp-desc note">{{ recipe.description }}</p>
                  <!-- S24 判定式成功率：数值放大 + 占比条（纸底工具页用 accent，非 ritual 深色）。 -->
                  <div
                    class="craft-rate"
                    role="img"
                    :aria-label="`基础成功率 ${Math.round(recipe.baseRate * 100)}%`"
                  >
                    <span class="craft-rate__num"
                      >{{ Math.round(recipe.baseRate * 100) }}<small>%</small></span
                    >
                    <span class="craft-rate__label">基础成功率</span>
                    <i class="craft-rate__gauge" aria-hidden="true">
                      <i
                        class="craft-rate__gauge-fill"
                        :class="{ low: recipe.baseRate < 0.5 }"
                        :style="{ '--gauge': recipe.baseRate }"
                      ></i>
                    </i>
                  </div>
                  <ul class="gp-materials note">
                    <li
                      v-for="material in recipe.materials"
                      :key="material.id"
                      :class="{ err: material.owned < material.need }"
                    >
                      {{ material.name }} {{ material.owned }} / {{ material.need }}
                    </li>
                  </ul>
                  <button
                    class="gp-button btn"
                    type="button"
                    :disabled="!canAct || !recipe.action || !!recipe.action?.disabledReason"
                    :title="recipe.action?.disabledReason"
                    @click="run(recipe.action)"
                  >
                    {{ recipe.action?.disabledReason ?? recipe.action?.label ?? '暂不可用' }}
                  </button>
                </div>
              </article>
            </div>
            <div v-if="activeArt.recipes.length > 8" class="gp-disclosure">
              <button
                class="gp-disclosure-button btn ghost sm"
                type="button"
                :aria-expanded="isExpanded(`craft-recipes-${activeArt.id}`)"
                :aria-controls="`gp-recipes-${activeArt.id}`"
                @click="toggleExpanded(`craft-recipes-${activeArt.id}`)"
              >
                {{ isExpanded(`craft-recipes-${activeArt.id}`) ? '收起' : '展开全部' }}
              </button>
            </div>
            <p v-if="!activeArt.recipes.length" class="gp-empty empty">此艺尚无配方。</p>

            <h5 class="gp-subtitle">
              研习
              <span class="wd-badge ink">{{ activeArt.books.length }}</span>
            </h5>
            <div
              v-if="activeArt.books.length"
              :id="`gp-books-${activeArt.id}`"
              class="gp-card-grid wd-itemgrid"
            >
              <article
                v-for="book in visibleItems(activeArt.books, `craft-books-${activeArt.id}`)"
                :key="book.id"
                class="gp-card wd-item"
              >
                <div class="wd-item-art" aria-hidden="true">
                  <ItemIcon :id="book.id" :mark="book.name.slice(0, 1)" />
                </div>
                <div class="wd-item-copy">
                  <div class="gp-card-title wd-item-heading">
                    <b class="wd-item-name">{{ book.name }}</b>
                    <span class="wd-item-tags">
                      <span class="wd-badge ink">
                        <i class="tier-dot" :class="bookTierDot(book.tier)"></i>{{ book.tier }}
                      </span>
                    </span>
                  </div>
                  <div class="gp-card-foot wd-item-meta">
                    <span class="wd-item-count">研习 {{ format(book.price) }} 灵石</span>
                  </div>
                  <button
                    class="gp-button btn ghost"
                    type="button"
                    :disabled="!canAct || !book.action || !!book.action?.disabledReason"
                    :title="book.action?.disabledReason"
                    @click="run(book.action)"
                  >
                    {{ book.action?.disabledReason ?? book.action?.label ?? '暂不可用' }}
                  </button>
                </div>
              </article>
            </div>
            <div v-if="activeArt.books.length > 8" class="gp-disclosure">
              <button
                class="gp-disclosure-button btn ghost sm"
                type="button"
                :aria-expanded="isExpanded(`craft-books-${activeArt.id}`)"
                :aria-controls="`gp-books-${activeArt.id}`"
                @click="toggleExpanded(`craft-books-${activeArt.id}`)"
              >
                {{ isExpanded(`craft-books-${activeArt.id}`) ? '收起' : '展开全部' }}
              </button>
            </div>
            <p v-if="!activeArt.books.length" class="gp-empty empty">此艺尚无典籍。</p>
          </div>
        </section>

        <section class="gp-section wd-section" aria-labelledby="gp-spots-title">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4 id="gp-spots-title">采集</h4>
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge ink">{{ craft.spots.length }} 处</span>
            </div>
          </header>
          <div class="wd-section-body">
            <div v-if="craft.spots.length" id="gp-spots-grid" class="gp-card-grid wd-itemgrid">
              <article
                v-for="spot in visibleItems(craft.spots, 'craft-spots')"
                :key="spot.id"
                class="gp-card wd-item"
              >
                <div class="wd-item-art" aria-hidden="true">
                  <InkIcon name="gather" :size="24" />
                </div>
                <div class="wd-item-copy">
                  <div class="gp-card-title wd-item-heading">
                    <b class="wd-item-name">{{ spot.name }}</b>
                  </div>
                  <p class="gp-desc note">可采：{{ spot.drops.join('、') }}</p>
                  <!-- B9：单键 + 数量步进，默认 1，拉满即全采。 -->
                  <div class="gp-gather">
                    <span class="gp-gather-count">
                      <button
                        class="gp-gather-step btn ghost sm"
                        type="button"
                        aria-label="减一趟"
                        :disabled="!canAct || gatherCount(spot.id) <= 1"
                        @click="setGatherCount(spot.id, gatherCount(spot.id) - 1)"
                      >
                        −
                      </button>
                      <input
                        class="gp-gather-input"
                        type="number"
                        min="1"
                        :value="gatherCount(spot.id)"
                        :aria-label="`${spot.name} 采集趟数`"
                        @change="
                          setGatherCount(spot.id, Number(($event.target as HTMLInputElement).value))
                        "
                      />
                      <button
                        class="gp-gather-step btn ghost sm"
                        type="button"
                        aria-label="加一趟"
                        :disabled="!canAct"
                        @click="setGatherCount(spot.id, gatherCount(spot.id) + 1)"
                      >
                        +
                      </button>
                    </span>
                    <button
                      class="gp-button btn"
                      type="button"
                      :disabled="!canAct || !spot.action"
                      @click="runGather(spot)"
                    >
                      {{
                        gatherCount(spot.id) >= gatherMax
                          ? '采尽本月'
                          : `采集 ${gatherCount(spot.id)} 趟`
                      }}
                    </button>
                  </div>
                </div>
              </article>
            </div>
            <div v-if="craft.spots.length > 8" class="gp-disclosure">
              <button
                class="gp-disclosure-button btn ghost sm"
                type="button"
                :aria-expanded="isExpanded('craft-spots')"
                aria-controls="gp-spots-grid"
                @click="toggleExpanded('craft-spots')"
              >
                {{ isExpanded('craft-spots') ? '收起' : '展开全部' }}
              </button>
            </div>
            <p v-if="!craft.spots.length" class="gp-empty empty">
              当前内容未开放采集地点，制作与研习不受影响。
            </p>
          </div>
        </section>
      </template>
    </div>

    <div v-else class="gp-page">
      <!-- F18 接线：宗门横幅（青云宗山门）。 -->
      <div class="gp-sect-banner" aria-hidden="true">
        <SceneImage :asset-key="sectBanner" alt="宗门山门" eager />
        <SceneImage :asset-key="sectEmblem" alt="宗门徽记" class="gp-sect-emblem" />
      </div>
      <header class="gp-heading">
        <div>
          <h3>宗门</h3>
          <p class="note">领取差事积累贡献，换取术法或晋升职位。</p>
        </div>
      </header>

      <template v-if="sect.joined">
        <section class="gp-section wd-section" aria-labelledby="gp-sect-name">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4 id="gp-sect-name">{{ sect.name }}</h4>
              <span class="note"
                >{{ sect.hallName
                }}<span v-if="sect.peakName !== '—'"> · {{ sect.peakName }}</span></span
              >
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge jade">{{ sect.rankName }}</span>
            </div>
          </header>
          <div class="wd-section-body">
            <dl class="gp-facts">
              <dt>职位</dt>
              <dd>{{ sect.rankName }}</dd>
              <dt>贡献</dt>
              <dd>{{ format(sect.contribution) }}</dd>
              <dt>声望</dt>
              <dd>{{ format(sect.prestige) }}</dd>
              <dt>派系</dt>
              <dd>{{ sect.factionName }}</dd>
              <dt v-if="sect.nextRankName">晋升</dt>
              <dd v-if="sect.nextRankName">
                {{ sect.nextRankName }} · 需 {{ sect.nextRankNeed }} 贡献
              </dd>
            </dl>
            <p v-if="sect.rankDescription" class="note">{{ sect.rankDescription }}</p>
            <button
              class="gp-button btn gp-wide"
              type="button"
              :disabled="!canAct || !sect.promotion || !!sect.promotion?.disabledReason"
              :title="sect.promotion?.disabledReason"
              @click="run(sect.promotion)"
            >
              {{ sect.promotion?.disabledReason ?? sect.promotion?.label ?? '暂不可用' }}
            </button>
          </div>
        </section>

        <section class="gp-section wd-section" aria-labelledby="gp-sect-build-title">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4 id="gp-sect-build-title">殿堂与建筑</h4>
              <span class="note">派系月俸不同，建筑以贡献重修</span>
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge ink">{{ sect.factionName }}</span>
            </div>
          </header>
          <div class="wd-section-body">
            <div class="gp-card-grid wd-itemgrid">
              <article v-for="b in sect.buildings" :key="b.id" class="gp-card wd-item">
                <div class="wd-item-main">
                  <strong>{{ b.name }}</strong>
                  <span class="wd-badge ink">{{ b.level }} 级</span>
                </div>
                <p class="note">{{ b.effect || '尚未重修' }}</p>
                <button
                  class="gp-button btn sm"
                  type="button"
                  :disabled="!canAct || !b.action || !!b.action.disabledReason"
                  :title="b.action?.disabledReason"
                  @click="run(b.action)"
                >
                  {{ b.action?.disabledReason ?? b.action?.label ?? '—' }}
                </button>
              </article>
            </div>
            <div v-if="sect.factions.length && sect.factionName === '未择'" class="gp-faction-row">
              <p class="note">入哪一脉，往后月俸与差事都不同：</p>
              <button
                v-for="f in sect.factions"
                :key="f.id"
                class="btn ghost sm"
                type="button"
                :disabled="!canAct || !f.action || !!f.action.disabledReason"
                :title="f.action?.disabledReason ?? f.stance"
                @click="run(f.action)"
              >
                {{ btnLabel('btn.confirm', '择定') }} · {{ f.name }}
              </button>
            </div>
            <button
              class="gp-button btn gp-wide"
              type="button"
              :disabled="!canAct || !sect.duty || !!sect.duty.disabledReason"
              :title="sect.duty?.disabledReason"
              @click="run(sect.duty)"
            >
              {{ sect.duty?.disabledReason ?? btnLabel('btn.act', '领一桩差事') }}
            </button>
            <button
              class="gp-button btn gp-wide"
              type="button"
              :disabled="!canAct || !sect.tournament || !!sect.tournament.disabledReason"
              :title="sect.tournament?.disabledReason"
              @click="run(sect.tournament)"
            >
              {{ sect.tournament?.disabledReason ?? btnLabel('btn.breakthrough', '赴宗门大比') }}
            </button>
          </div>
        </section>

        <section class="gp-section wd-section" aria-labelledby="gp-tasks-title">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4 id="gp-tasks-title">宗门差事</h4>
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge ink">{{ sect.tasks.length }} 项</span>
            </div>
          </header>
          <div class="wd-section-body">
            <div v-if="sect.tasks.length" id="gp-tasks-grid" class="gp-card-grid wd-itemgrid">
              <article
                v-for="task in visibleItems(sect.tasks, 'sect-tasks')"
                :key="task.id"
                class="gp-card wd-item"
              >
                <div class="wd-item-art" aria-hidden="true">
                  <InkIcon name="authority" :size="24" />
                </div>
                <div class="wd-item-copy">
                  <div class="gp-card-title wd-item-heading">
                    <b class="wd-item-name">{{ task.name }}</b>
                    <span class="wd-item-tags">
                      <span class="wd-badge gold">贡献 +{{ task.contribution }}</span>
                    </span>
                  </div>
                  <p v-if="task.description" class="gp-desc note">{{ task.description }}</p>
                  <p class="note">受伤风险 {{ format(task.risk * 100) }}%</p>
                  <button
                    class="gp-button btn"
                    type="button"
                    :disabled="!canAct || !task.action"
                    @click="run(task.action)"
                  >
                    {{ task.action?.label ?? '暂不可用' }}
                  </button>
                </div>
              </article>
            </div>
            <div v-if="sect.tasks.length > 8" class="gp-disclosure">
              <button
                class="gp-disclosure-button btn ghost sm"
                type="button"
                :aria-expanded="isExpanded('sect-tasks')"
                aria-controls="gp-tasks-grid"
                @click="toggleExpanded('sect-tasks')"
              >
                {{ isExpanded('sect-tasks') ? '收起' : '展开全部' }}
              </button>
            </div>
            <p v-if="!sect.tasks.length" class="gp-empty empty">宗门暂无可领取的差事。</p>
          </div>
        </section>

        <section class="gp-section wd-section" aria-labelledby="gp-skills-title">
          <header class="gp-section-head wd-section-head">
            <div class="wd-section-heading">
              <h4 id="gp-skills-title">贡献换术法</h4>
            </div>
            <div class="wd-section-head-right">
              <span class="wd-badge ink">{{ sect.skills.length }} 项</span>
            </div>
          </header>
          <div class="wd-section-body">
            <div v-if="sect.skills.length" id="gp-skills-grid" class="gp-card-grid wd-itemgrid">
              <article
                v-for="skill in visibleItems(sect.skills, 'sect-skills')"
                :key="skill.id"
                class="gp-card wd-item"
              >
                <div class="wd-item-art" aria-hidden="true">
                  <InkIcon name="shentong" :size="24" />
                </div>
                <div class="wd-item-copy">
                  <div class="gp-card-title wd-item-heading">
                    <b class="wd-item-name">{{ skill.name }}</b>
                    <span class="wd-item-tags">
                      <span class="wd-badge ink">{{ skill.level }}</span>
                    </span>
                  </div>
                  <div class="gp-card-foot wd-item-meta">
                    <span class="wd-item-count">需 {{ format(skill.price) }} 贡献</span>
                  </div>
                  <button
                    class="gp-button btn ghost"
                    type="button"
                    :disabled="!canAct || !skill.action || !!skill.action?.disabledReason"
                    :title="skill.action?.disabledReason"
                    @click="run(skill.action)"
                  >
                    {{ skill.action?.disabledReason ?? skill.action?.label ?? '暂不可用' }}
                  </button>
                </div>
              </article>
            </div>
            <div v-if="sect.skills.length > 8" class="gp-disclosure">
              <button
                class="gp-disclosure-button btn ghost sm"
                type="button"
                :aria-expanded="isExpanded('sect-skills')"
                aria-controls="gp-skills-grid"
                @click="toggleExpanded('sect-skills')"
              >
                {{ isExpanded('sect-skills') ? '收起' : '展开全部' }}
              </button>
            </div>
            <p v-if="!sect.skills.length" class="gp-empty empty">藏经阁暂无可换取术法。</p>
          </div>
        </section>
      </template>
      <div v-else class="gp-empty empty gp-sect-empty">
        <b>尚未加入宗门</b>
        <p>当前以散修身份行走，宗门差事与藏经阁尚未开放。</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.game-panels {
  width: 100%;
  min-width: 0;
}
/* S24 判定式成功率：卡片内放大数值 + 占比条；<50% 转朱砂警示，≥50% 走翡翠。 */
.craft-rate {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 4px 10px;
  margin: 6px 0 8px;
}
.craft-rate__num {
  color: var(--accent);
  font-family: var(--font-title);
  font-size: var(--fs-card);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.craft-rate__num small {
  font-size: 12px;
  margin-left: 1px;
}
.craft-rate__label {
  color: var(--muted);
  font-size: var(--fs-caption);
}
.craft-rate__gauge {
  grid-column: 1 / -1;
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ink) 9%, var(--paper2));
  overflow: hidden;
}
.craft-rate__gauge-fill {
  display: block;
  width: 100%;
  height: 100%;
  background: linear-gradient(90deg, var(--jade), var(--jade-deep));
  transform: scaleX(var(--gauge, 0));
  transform-origin: left center;
}
.craft-rate__gauge-fill.low {
  background: linear-gradient(
    90deg,
    var(--cinnabar),
    color-mix(in srgb, var(--cinnabar) 70%, var(--gold))
  );
}
.game-panels button {
  font: inherit;
}
.gp-tabs,
.gp-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.gp-tabs {
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.gp-page {
  min-width: 0;
}
/* F18 接线：四艺 / 宗门主图。 */
.gp-art-banner,
.gp-sect-banner {
  height: clamp(96px, 15vw, 150px);
  margin-bottom: 14px;
  overflow: hidden;
  border-radius: var(--radius-soft);
}
.gp-art-banner :deep(.scene-image),
.gp-sect-banner :deep(.scene-image) {
  height: 100%;
  border: 0;
}
.gp-furnace-wrap {
  display: flex;
  align-items: center;
  margin-left: auto;
}
.gp-furnace {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 0;
}
.gp-heading,
.gp-section-head,
.gp-card-title,
.gp-card-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.gp-heading {
  margin-bottom: 16px;
}
.gp-heading h3,
.gp-section h4,
.gp-subtitle {
  margin: 0;
}
.gp-heading p,
.gp-section p {
  margin: 4px 0 0;
}
.gp-balance {
  flex: none;
  padding: 4px 10px;
  font-variant-numeric: tabular-nums;
}
.gp-section {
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
.gp-card-grid {
  gap: 10px;
}
.gp-art-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.gp-art-grid > .panel {
  margin-top: 0;
}
.gp-card,
.gp-recipe,
.gp-art-card {
  min-width: 0;
  padding: 12px;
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
.wd-item-heading,
.wd-item-tags,
.wd-item-meta {
  min-width: 0;
}
.wd-item-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
}
.wd-item-count,
.wd-item-meta,
.gp-facts {
  font-variant-numeric: tabular-nums;
}
.gp-art-card {
  display: grid;
  gap: 2px;
  text-align: left;
}
.gp-art-card b {
  overflow-wrap: anywhere;
}
.gp-art-card span,
.gp-art-card small {
  overflow-wrap: anywhere;
}
.gp-card-title {
  flex-wrap: wrap;
}
.gp-card-title b {
  overflow-wrap: anywhere;
}
.gp-card-foot {
  flex-wrap: wrap;
  margin: 0;
}
.gp-button {
  width: auto;
  min-width: 120px;
  max-width: 240px;
  margin-top: 2px;
  overflow-wrap: anywhere;
}
/* G3/C11：坊市物品卡改紧凑行——icon40 左 / 名+价中 / 出售按钮右置 ≤96px，
   卡高 ≤88（原 434×167 大白卡）。buy/sell 同构共用。 */
.gp-card.wd-item {
  grid-template-columns: 40px minmax(0, 1fr) auto;
  grid-template-rows: auto auto auto;
  min-height: 0;
  padding: 8px 10px;
  gap: 2px 10px;
}
.gp-card .wd-item-art {
  grid-column: 1;
  grid-row: 1 / span 3;
  width: 40px;
  height: 40px;
}
.gp-card .wd-item-copy {
  display: contents;
}
.gp-card .gp-card-title {
  grid-column: 2;
  grid-row: 1;
}
.gp-card .gp-desc {
  grid-column: 2;
  grid-row: 2;
  margin: 0;
}
.gp-card .gp-card-foot {
  grid-column: 2;
  grid-row: 3;
}
.gp-card .gp-button {
  grid-column: 3;
  grid-row: 1 / span 3;
  align-self: center;
  min-width: 72px;
  max-width: 96px;
  min-height: 30px;
  margin: 0;
}
.gp-wide {
  width: auto;
  min-width: 150px;
}
.gp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.gp-actions .gp-button {
  flex: none;
}
/* B9：采集步进器 + 单键。 */
.gp-gather {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.gp-gather .gp-button {
  flex: none;
}
.gp-gather-count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.gp-gather-step {
  min-width: 34px;
  padding-inline: 8px;
}
.gp-gather-input {
  width: 56px;
  min-height: 30px;
  padding: 3px 6px;
  text-align: center;
}
.gp-subtitle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 8px;
}
.gp-recipe-list {
  display: grid;
  gap: 10px;
}
.gp-materials {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.gp-facts {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 7px 12px;
  margin: 0 0 12px;
}
.gp-facts dt {
  min-width: 0;
}
.gp-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.gp-message {
  margin: 0 0 10px;
  padding: 7px 10px;
}
.gp-disclosure {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.gp-disclosure-button {
  width: auto;
  min-width: 96px;
}
.gp-sect-empty {
  margin-top: 16px;
}
.gp-sect-empty p {
  margin-bottom: 0;
}
@media (max-width: 680px) {
  .gp-card-grid,
  .gp-art-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .gp-tabs button {
    flex: 1 1 0;
    padding-inline: 8px;
  }
  .gp-heading {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .gp-tabs button,
  .gp-filters button,
  .gp-disclosure-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .game-panels,
  .game-panels .panel,
  .game-panels .tab,
  .game-panels .btn {
    animation: none;
    transition: none;
  }
}
</style>
