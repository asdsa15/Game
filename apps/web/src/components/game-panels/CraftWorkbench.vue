<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import FurnaceAnimation from '../FurnaceAnimation.vue';
import InkIcon from '../InkIcon.vue';
import ItemIcon from '../ItemIcon.vue';
import SceneImage from '../SceneImage.vue';
import type { CraftModel, PanelAction } from '../panel-model';
import { craftArtBannerKey, craftProductSceneKey, type SceneAssetKey } from '../../scene-assets';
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
const activeArtBanner = computed<SceneAssetKey | null>(() =>
  activeArt.value ? craftArtBannerKey(activeArt.value.id) : null,
);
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
          @click="emit('toggleFurnace')"
        >
          <FurnaceAnimation :open="furnaceOpen" />
          <span>{{ furnaceOpen ? '合炉' : '开炉' }}</span>
        </button>
      </div>
      <span class="gp-balance"
        >灵石 <b class="wd-badge gold">{{ formatCount(stones) }}</b></span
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
                  @click="emit('run', recipe.action)"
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
