<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import FurnaceAnimation from '../FurnaceAnimation.vue';
import InkIcon from '../InkIcon.vue';
import ItemIcon from '../ItemIcon.vue';
import SceneImage from '../SceneImage.vue';
import type { CraftModel, PanelAction } from '../panel-model';
import { craftProductSceneKey, workbenchSceneKey, type SceneAssetKey } from '../../scene-assets';
import { formatCount, useExpandable } from './panel-utils';

const props = defineProps<{
  craft: CraftModel;
  stones: number;
  canAct: boolean;
  furnaceOpen: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
  toggleFurnace: [];
  gather: [spotId: string, count: number | 'max'];
}>();

const craftArt = ref('dan');
const { isExpanded, toggleExpanded, visibleItems } = useExpandable();

const BOOK_TIER_DOTS: Record<string, string> = {
  huang: 'tier-common',
  xuan: 'tier-good',
  di: 'tier-rare',
};
function bookTierDot(tier: unknown): string {
  return BOOK_TIER_DOTS[String(tier ?? '')] ?? 'tier-common';
}

const activeArt = computed(
  () => props.craft.arts.find((art) => art.id === craftArt.value) ?? props.craft.arts[0],
);
/** P0 批次七接线：四艺工作台主舞台（炉鼎/砧鼎/玉案/星盘，对标 205259）。 */
const activeStage = computed<SceneAssetKey | null>(() =>
  activeArt.value ? workbenchSceneKey(activeArt.value.id) : null,
);
const artXpPct = computed(() => {
  const art = activeArt.value;
  if (!art || !art.nextNeed || art.nextNeed <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((art.experience / art.nextNeed) * 100)));
});
const selectedRecipeId = ref('');
const searchQuery = ref('');
const craftableOnly = ref(false);

watch(
  activeArt,
  (art) => {
    const recipes = art?.recipes ?? [];
    if (!recipes.some((r) => r.id === selectedRecipeId.value)) {
      selectedRecipeId.value = recipes[0]?.id ?? '';
    }
  },
  { immediate: true },
);

const selectedRecipe = computed(
  () =>
    activeArt.value?.recipes.find((r) => r.id === selectedRecipeId.value) ??
    activeArt.value?.recipes[0] ??
    null,
);
const filteredRecipes = computed(() => {
  const recipes = activeArt.value?.recipes ?? [];
  const q = searchQuery.value.trim().toLowerCase();
  return recipes.filter((r) => {
    if (craftableOnly.value && (!r.action || !!r.action.disabledReason)) return false;
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      (r.description ?? '').toLowerCase().includes(q) ||
      r.materials.some((m) => m.name.toLowerCase().includes(q))
    );
  });
});
const game = useGame();
const scarPill = computed(() => {
  const legacy = game.state ? toLegacyView(game.state) : {};
  const view = daoScarView(legacy, CONTENT);
  return { count: view.count, path: view.paths.find((p) => p.id === 'pill') };
});

/** B9：采集趟数步进，每点独立计数；拉到上限即「采尽本月」（do_gather max）。 */
const GATHER_MAX = 5;
const gatherCounts = ref<Record<string, number>>({});
function gatherCount(spotId: string): number {
  return Math.min(GATHER_MAX, Math.max(1, gatherCounts.value[spotId] ?? 1));
}
function setGatherCount(spotId: string, value: number): void {
  gatherCounts.value[spotId] = Math.min(GATHER_MAX, Math.max(1, Math.trunc(value) || 1));
}
function runGather(spot: { id: string; action: PanelAction | null }): void {
  if (!spot.action || !props.canAct) return;
  const count = gatherCount(spot.id);
  emit('gather', spot.id, count >= GATHER_MAX ? 'max' : count);
}
</script>

<template>
  <div class="gp-page">
    <header class="gp-heading">
      <div>
        <h3>四艺工作台</h3>
        <p class="note">择艺入炉、辅料合炼；每次制作推进一月。</p>
      </div>
      <span class="gp-balance"
        >灵石 <b class="wd-badge gold">{{ formatCount(stones) }}</b></span
      >
    </header>

    <div v-if="craft.arts.length" class="cw-art-bar">
      <div class="gp-art-grid cw-art-tabs">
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
        </button>
      </div>
      <div v-if="activeArt" class="cw-xp-strip">
        <div class="cw-xp-head">
          <span>{{ activeArt.name }} · {{ activeArt.level }} 级</span>
          <span class="note">{{ activeArt.experience }} / {{ activeArt.nextNeed ?? '圆满' }}</span>
        </div>
        <i class="wd-bar gold" aria-hidden="true">
          <i class="wd-bar-fill" :style="{ '--bar-value': artXpPct / 100 }"></i>
        </i>
      </div>
    </div>
    <p v-else class="gp-empty empty">技艺内容尚未载入。</p>

    <template v-if="activeArt">
      <!-- 中央全宽工作台舞台 + 左右半透明辅料/配方浮槽（对标 205259） -->
      <section class="cw-stage" aria-label="炼艺主舞台">
        <SceneImage
          v-if="activeStage"
          :asset-key="activeStage"
          :alt="`${activeArt.name}工作台`"
          class="cw-stage-bg"
          eager
        />
        <div class="cw-stage-veil" aria-hidden="true" />
        <div class="cw-stage-grid">
          <div class="cw-slot">
            <span class="cw-slot-title">辅料与产物</span>
            <template v-if="selectedRecipe">
              <div class="cw-slot-product">
                <div class="wd-item-art" aria-hidden="true">
                  <SceneImage
                    v-if="craftProductSceneKey(activeArt.id, selectedRecipe.tier)"
                    :asset-key="craftProductSceneKey(activeArt.id, selectedRecipe.tier)!"
                    :alt="`${selectedRecipe.name}产物图`"
                  />
                  <ItemIcon
                    v-else
                    :id="selectedRecipe.id"
                    :mark="selectedRecipe.name.slice(0, 1)"
                  />
                </div>
                <div>
                  <b>{{ selectedRecipe.name }}</b>
                  <small class="note">参考 {{ selectedRecipe.level }} 级</small>
                </div>
              </div>
              <ul class="gp-materials note cw-slot-mats">
                <li
                  v-for="material in selectedRecipe.materials"
                  :key="material.id"
                  :class="{ err: material.owned < material.need }"
                >
                  {{ material.name }} {{ material.owned }} / {{ material.need }}
                </li>
              </ul>
            </template>
            <p v-else class="note">暂未选定配方。</p>
          </div>

          <div class="cw-hero">
            <button
              class="gp-furnace btn ghost cw-furnace-btn"
              type="button"
              data-testid="craft-furnace"
              :aria-pressed="furnaceOpen"
              :aria-label="furnaceOpen ? '合上炼炉' : '打开炼炉'"
              @click="emit('toggleFurnace')"
            >
              <FurnaceAnimation :open="furnaceOpen" />
              <span>{{ furnaceOpen ? '合炉' : '开炉' }}</span>
            </button>
            <template v-if="selectedRecipe">
              <div
                class="cw-rate-hero"
                role="img"
                :aria-label="`成功率 ${Math.round(selectedRecipe.baseRate * 100)}%`"
              >
                <span class="cw-rate-label">成功率</span>
                <strong class="cw-rate-num"
                  >{{ Math.round(selectedRecipe.baseRate * 100) }}<small>%</small></strong
                >
                <i class="craft-rate__gauge cw-rate-gauge" aria-hidden="true">
                  <i
                    class="craft-rate__gauge-fill"
                    :class="{ low: selectedRecipe.baseRate < 0.5 }"
                    :style="{ '--gauge': selectedRecipe.baseRate }"
                  ></i>
                </i>
              </div>
              <button
                class="btn cw-craft-cta"
                type="button"
                :disabled="
                  !canAct || !selectedRecipe.action || !!selectedRecipe.action?.disabledReason
                "
                :title="selectedRecipe.action?.disabledReason"
                @click="emit('run', selectedRecipe.action)"
              >
                {{
                  selectedRecipe.action?.disabledReason ??
                  selectedRecipe.action?.label ??
                  '开炉制作'
                }}
              </button>
            </template>
          </div>

          <div class="cw-slot">
            <span class="cw-slot-title">技艺与加成</span>
            <p class="cw-slot-stat">
              <b>{{ activeArt.statName || activeArt.name }}</b>
              <span v-if="activeArt.statValue" class="wd-badge jade">{{
                activeArt.statValue
              }}</span>
            </p>
            <p class="note cw-slot-desc">
              {{ selectedRecipe?.description || activeArt.description }}
            </p>
          </div>
        </div>
      </section>

      <section class="gp-section wd-section">
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4>配方库</h4>
            <span class="wd-badge jade">{{ filteredRecipes.length }} 方</span>
          </div>
          <div class="cw-filter-bar">
            <input
              v-model="searchQuery"
              class="cw-search"
              type="search"
              data-testid="craft-recipe-search"
              placeholder="搜索配方…"
              aria-label="搜索配方"
            />
            <button
              type="button"
              class="wd-chip"
              :class="{ on: craftableOnly }"
              data-testid="craft-filter-craftable"
              :aria-pressed="craftableOnly"
              @click="craftableOnly = !craftableOnly"
            >
              仅看可制
            </button>
          </div>
        </header>
        <div class="wd-section-body">
          <div
            v-if="activeArt.id === 'dan' && scarPill.count > 0 && scarPill.path"
            class="wd-item"
            data-testid="craft-clear-scar-card"
          >
            <div class="wd-item-copy">
              <div class="gp-card-title wd-item-heading">
                <b class="wd-item-name">清道丹 · 祛道伤（当前 {{ scarPill.count }} 道）</b>
              </div>
              <p class="gp-desc note">{{ scarPill.path.desc }}（{{ scarPill.path.costText }}）</p>
              <button
                class="gp-button btn"
                type="button"
                data-testid="craft-clear-scar"
                :disabled="!canAct || !scarPill.path.available"
                :title="scarPill.path.disabledReason"
                @click="
                  emit('run', {
                    name: 'do_clearscar',
                    args: ['pill'],
                    label: '炼清道丹祛伤',
                    hint: scarPill.path.costText,
                  })
                "
              >
                {{ scarPill.path.disabledReason ?? '开炉炼清道丹（消一道伤）' }}
              </button>
            </div>
          </div>

          <div
            v-if="filteredRecipes.length"
            :id="`gp-recipes-${activeArt.id}`"
            class="gp-recipe-list wd-itemgrid"
          >
            <article
              v-for="recipe in visibleItems(filteredRecipes, `craft-recipes-${activeArt.id}`)"
              :key="recipe.id"
              class="gp-recipe wd-item cw-recipe-card"
              :class="{ 'is-selected': selectedRecipe?.id === recipe.id }"
              @click="selectedRecipeId = recipe.id"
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
                  @click.stop="emit('run', recipe.action)"
                >
                  {{ recipe.action?.disabledReason ?? recipe.action?.label ?? '暂不可用' }}
                </button>
              </div>
            </article>
          </div>
          <div v-if="filteredRecipes.length > 8" class="gp-disclosure">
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
          <p v-if="!filteredRecipes.length" class="gp-empty empty">未找到符合条件的配方。</p>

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
                  <span class="wd-item-count">研习 {{ formatCount(book.price) }} 灵石</span>
                </div>
                <button
                  class="gp-button btn ghost"
                  type="button"
                  :disabled="!canAct || !book.action || !!book.action?.disabledReason"
                  :title="book.action?.disabledReason"
                  @click="emit('run', book.action)"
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
                      gatherCount(spot.id) >= GATHER_MAX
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
</template>

<style scoped>
.cw-art-bar {
  display: grid;
  gap: 8px;
}
.cw-art-tabs {
  margin: 0;
}
.cw-xp-strip {
  display: grid;
  gap: 4px;
  padding: 6px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.cw-xp-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}
.cw-xp-strip .wd-bar {
  height: 5px;
}
.cw-stage {
  position: relative;
  overflow: hidden;
  padding: 14px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.cw-stage-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: inherit;
  opacity: 0.34;
}
.cw-stage-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 50% 45%,
    color-mix(in srgb, var(--paper) 45%, transparent),
    color-mix(in srgb, var(--paper) 82%, transparent)
  );
}
.cw-stage-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(180px, 230px) minmax(0, 1fr);
  align-items: center;
  gap: 12px;
}
.cw-slot {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--panel-surface) 84%, transparent);
  backdrop-filter: blur(4px);
}
.cw-slot-title {
  color: var(--jade-deep);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 2px;
}
.cw-slot-product {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cw-slot-product b {
  display: block;
  font-size: 13.5px;
  color: var(--strong);
}
.cw-slot-mats {
  margin: 0;
}
.cw-slot-stat {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
}
.cw-slot-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
}
.cw-hero {
  display: grid;
  justify-items: center;
  gap: 8px;
  text-align: center;
}
.cw-furnace-btn {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.cw-rate-hero {
  display: grid;
  justify-items: center;
  gap: 3px;
  width: 100%;
}
.cw-rate-label {
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 2px;
}
.cw-rate-num {
  color: var(--jade-deep);
  font-family: var(--font-title);
  font-size: 30px;
  line-height: 1;
}
.cw-rate-num small {
  font-size: 14px;
}
.cw-rate-gauge {
  width: 100%;
  max-width: 160px;
}
.cw-craft-cta {
  width: 100%;
  min-height: 38px;
}
.cw-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.cw-search {
  min-width: 140px;
  padding: 4px 10px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
}
.cw-recipe-card {
  cursor: pointer;
}
.cw-recipe-card.is-selected {
  border-color: var(--jade);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--jade) 18%, transparent);
}
@media (max-width: 720px) {
  .cw-stage-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
