<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { daoScarView, seasonOf, toLegacyView, type GameEvent } from '@wendao/core';
import { useGame } from '../../stores/game';
import FurnaceAnimation from '../FurnaceAnimation.vue';
import FxSprite from '../FxSprite.vue';
import InkIcon from '../InkIcon.vue';
import ItemIcon from '../ItemIcon.vue';
import SceneImage from '../SceneImage.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../ui/SegmentedTabs.vue';
import type { CraftModel, MaterialSource, PanelAction } from '../panel-model';
import { usePlayNav } from '../../play-nav';
import { craftProductSceneKey, workbenchSceneKey, type SceneAssetKey } from '../../scene-assets';
import type { UiFxEvent } from '../../ui-art';
import { formatCount, useExpandable } from './panel-utils';

type WorkbenchTab = 'recipes' | 'books' | 'spots';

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
  openMarket: [];
}>();

const playNav = usePlayNav();
const craftArt = ref('dan');
const rightTab = ref<WorkbenchTab>('recipes');
const { isExpanded, toggleExpanded, visibleItems } = useExpandable();
const subTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'recipes', label: '配方', badge: activeArt.value?.recipes.length ?? 0, tone: 'jade' },
  { id: 'books', label: '研习', badge: activeArt.value?.books.length ?? 0 },
  { id: 'spots', label: '采集', badge: props.craft.spots.length },
]);

const BOOK_TIER_DOTS: Record<string, string> = {
  huang: 'tier-common',
  xuan: 'tier-good',
  di: 'tier-rare',
};
const BOOK_TIER_LABELS: Record<string, string> = {
  huang: '黄阶',
  xuan: '玄阶',
  di: '地阶',
  tian: '天阶',
};
function bookTierDot(tier: unknown): string {
  return BOOK_TIER_DOTS[String(tier ?? '')] ?? 'tier-common';
}
function bookTierLabel(tier: unknown): string {
  const key = String(tier ?? '');
  return BOOK_TIER_LABELS[key] ?? key;
}

const activeArt = computed(
  () => props.craft.arts.find((art) => art.id === craftArt.value) ?? props.craft.arts[0],
);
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
const sourceMaterialId = ref('');
const sourceMaterial = computed(
  () => selectedRecipe.value?.materials.find((m) => m.id === sourceMaterialId.value) ?? null,
);
watch(selectedRecipe, () => {
  sourceMaterialId.value = '';
});
function toggleSources(materialId: string): void {
  sourceMaterialId.value = sourceMaterialId.value === materialId ? '' : materialId;
}
function openSource(source: MaterialSource): void {
  const go = source.go;
  if (!go) return;
  if (go.action === 'market') emit('openMarket');
  else if (go.action === 'spots') rightTab.value = 'spots';
  else playNav.go(go.route);
}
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
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const scarPill = computed(() => {
  const view = daoScarView(legacy.value, CONTENT);
  return { count: view.count, path: view.paths.find((p) => p.id === 'pill') };
});
const seasonName = computed(() => (game.state ? seasonOf(game.state.meta) : ''));
const lingqiName = computed(() => {
  const raw = CONTENT.LINGQI;
  const map =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const row = map[String(legacy.value.lingqi ?? '')];
  if (row && typeof row === 'object' && !Array.isArray(row)) {
    return String((row as Record<string, unknown>).name ?? legacy.value.lingqi ?? '');
  }
  return String(legacy.value.lingqi ?? '');
});
const flameTier = computed(() => {
  const tier = String(selectedRecipe.value?.tier ?? '');
  if (tier === 'tian' || tier === 'di') return 'gold';
  if (tier === 'xuan') return 'jade';
  return 'ember';
});

interface CraftResultCue {
  id: number;
  tone: 'success' | 'great' | 'fail';
  text: string;
}
const craftFx = ref<{ key: number; event: UiFxEvent } | null>(null);
const craftCue = ref<CraftResultCue | null>(null);
const autoOpenFurnace = ref(false);
let craftSeq = 0;
let craftTimer = 0;
let seenCraftEvent: GameEvent | null = game.events[0] ?? null;

function triggerCraftFeedback(tone: CraftResultCue['tone'], text: string): void {
  window.clearTimeout(craftTimer);
  const id = ++craftSeq;
  autoOpenFurnace.value = true;
  craftCue.value = { id, tone, text };
  craftFx.value = {
    key: id,
    event: tone === 'fail' ? 'fx_hit' : tone === 'great' ? 'fx_breakthrough' : 'fx_spirit_activate',
  };
  craftTimer = window.setTimeout(() => {
    autoOpenFurnace.value = false;
    if (craftCue.value?.id === id) craftCue.value = null;
  }, 1500);
}

watch(
  () => game.events[0] ?? null,
  (latest) => {
    if (!latest) {
      seenCraftEvent = null;
      return;
    }
    if (latest === seenCraftEvent) return;
    const batch: GameEvent[] = [];
    for (const event of game.events) {
      if (event === seenCraftEvent) break;
      batch.push(event);
    }
    seenCraftEvent = latest;
    const craftLog = batch.find(
      (ev) =>
        ev.type === 'log' &&
        (ev.cat === 'craft' || /成丹|炼成|炼制|炸炉|废丹|制符|布阵/.test(ev.text)),
    );
    if (!craftLog || craftLog.type !== 'log') return;
    const txt = craftLog.text;
    if (craftLog.cls === 'danger' || /失败|炸炉|废丹|损毁/.test(txt)) {
      triggerCraftFeedback('fail', '火候失控 · 炼制未成');
    } else if (/极品|上品|圆满|大成/.test(txt)) {
      triggerCraftFeedback('great', '灵光冲霄 · 佳品出炉');
    } else {
      triggerCraftFeedback('success', '丹香器鸣 · 炼制功成');
    }
  },
);

onBeforeUnmount(() => {
  window.clearTimeout(craftTimer);
});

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
  <div class="gp-page cw-page">
    <p v-if="!craft.arts.length || !activeArt" class="gp-empty empty">技艺内容尚未载入。</p>

    <div v-else class="play-split is-wide-stage cw-split">
      <aside class="play-split-stage cw-stage-column" aria-label="炼艺主舞台">
        <header class="cw-art-head">
          <div class="cw-art-tabs" role="tablist" aria-label="选择四艺">
            <button
              v-for="art in craft.arts"
              :key="art.id"
              type="button"
              role="tab"
              class="cw-art-tab"
              :class="{ on: activeArt.id === art.id }"
              :aria-selected="activeArt.id === art.id"
              :aria-pressed="activeArt.id === art.id"
              @click="craftArt = art.id"
            >
              <b>{{ art.name }}</b>
              <small>{{ art.level }}级</small>
            </button>
          </div>
          <p
            v-if="activeArt.id === 'dan'"
            class="note cw-yusuidan-note"
            data-testid="craft-yusuidan-hint"
          >
            玉髓丹（骨灵花 1 + 蓝幽草 2 + 补气草 2）：成体丹不可批量误服，完成淬皮后请前往「人物 →
            体质」确认炼服。
          </p>
          <div class="cw-xp-strip">
            <div class="cw-xp-head">
              <span class="note tnum">
                修习 {{ activeArt.experience }} / {{ activeArt.nextNeed ?? '圆满' }}
              </span>
              <span class="cw-stones tnum">灵石 {{ formatCount(stones) }}</span>
            </div>
            <i class="wd-bar gold" aria-hidden="true">
              <i class="wd-bar-fill" :style="{ '--bar-value': artXpPct / 100 }"></i>
            </i>
          </div>
        </header>

        <div
          class="cw-hero-stage"
          :class="[
            `is-flame-${flameTier}`,
            {
              'is-craft-success': craftCue?.tone === 'success' || craftCue?.tone === 'great',
              'is-craft-fail': craftCue?.tone === 'fail',
            },
          ]"
        >
          <SceneImage
            v-if="activeStage"
            :asset-key="activeStage"
            :alt="`${activeArt.name}工作台`"
            class="cw-stage-bg"
            eager
          />
          <div class="cw-stage-scrim" aria-hidden="true" />
          <div class="cw-flame-aura" aria-hidden="true" />
          <FxSprite v-if="craftFx" :key="craftFx.key" :event="craftFx.event" class="cw-stage-fx" />
          <div class="cw-stage-pill play-frosted">
            <b>{{ selectedRecipe?.name ?? activeArt.name }}</b>
            <span>{{
              selectedRecipe ? `${selectedRecipe.level} 级` : `${activeArt.level} 级`
            }}</span>
          </div>
          <div v-if="seasonName || lingqiName" class="cw-env-pills">
            <span v-if="seasonName" class="cw-env-chip">{{ seasonName }}季</span>
            <span v-if="lingqiName" class="cw-env-chip">灵脉 · {{ lingqiName }}</span>
          </div>
          <div v-if="selectedRecipe" class="cw-float-slot is-left">
            <div class="cw-slot-art" aria-hidden="true">
              <SceneImage
                v-if="craftProductSceneKey(activeArt.id, selectedRecipe.tier)"
                :asset-key="craftProductSceneKey(activeArt.id, selectedRecipe.tier)!"
                :alt="`${selectedRecipe.name}产物图`"
              />
              <ItemIcon v-else :id="selectedRecipe.id" :mark="selectedRecipe.name.slice(0, 1)" />
            </div>
            <span class="cw-slot-cap">产物</span>
          </div>
          <div class="cw-float-slot is-right">
            <button
              class="gp-furnace cw-furnace-btn"
              type="button"
              data-testid="craft-furnace"
              :aria-pressed="furnaceOpen || autoOpenFurnace"
              :aria-label="furnaceOpen || autoOpenFurnace ? '合上炼炉' : '打开炼炉'"
              @click="emit('toggleFurnace')"
            >
              <FurnaceAnimation :open="furnaceOpen || autoOpenFurnace" />
              <span>{{ furnaceOpen || autoOpenFurnace ? '合炉' : '开炉' }}</span>
            </button>
            <span v-if="activeArt.statValue" class="cw-stat-pill">
              {{ activeArt.statValue }}
            </span>
          </div>
          <span
            v-if="craftCue"
            :key="craftCue.id"
            class="cw-result-float"
            :class="`is-${craftCue.tone}`"
            role="status"
          >
            {{ craftCue.text }}
          </span>
        </div>

        <div class="cw-sheet">
          <template v-if="selectedRecipe">
            <ul class="cw-mat-list" aria-label="所需辅料">
              <li
                v-for="material in selectedRecipe.materials"
                :key="material.id"
                class="cw-mat-chip tnum"
                :class="{ 'is-lack': material.owned < material.need }"
              >
                <button
                  v-if="material.owned < material.need"
                  type="button"
                  class="cw-mat-lack-btn"
                  title="查看已知来源"
                  :aria-expanded="sourceMaterialId === material.id"
                  data-testid="craft-mat-lack-btn"
                  :data-material="material.id"
                  @click="toggleSources(material.id)"
                >
                  {{ material.name }} {{ material.owned }}/{{ material.need }} · 找来源
                </button>
                <template v-else
                  >{{ material.name }} {{ material.owned }}/{{ material.need }}</template
                >
              </li>
            </ul>
            <div
              v-if="sourceMaterial"
              class="cw-source-panel"
              data-testid="craft-material-sources"
              :data-material="sourceMaterial.id"
            >
              <div class="cw-source-head">
                <strong>{{ sourceMaterial.name }} · 已知来源</strong>
                <button
                  type="button"
                  class="cw-source-close"
                  data-testid="craft-material-sources-close"
                  @click="sourceMaterialId = ''"
                >
                  收起
                </button>
              </div>
              <ul v-if="sourceMaterial.sources.length" class="cw-source-list">
                <li
                  v-for="source in sourceMaterial.sources"
                  :key="source.id"
                  class="cw-source-item"
                  data-testid="craft-material-source"
                  :data-kind="source.kind"
                >
                  <span class="cw-source-name">{{ source.label }}</span>
                  <span class="cw-source-detail">{{ source.detail }}</span>
                  <button
                    v-if="source.go"
                    type="button"
                    class="btn sm cw-source-go"
                    data-testid="craft-material-source-go"
                    @click="openSource(source)"
                  >
                    {{ source.actionLabel ?? '前往' }}
                  </button>
                </li>
              </ul>
              <p v-else class="note cw-source-empty" data-testid="craft-material-sources-empty">
                暂无已知来源（暂未收录）
              </p>
            </div>
            <div
              class="cw-rate-capsule"
              role="img"
              :aria-label="`成功率 ${Math.round(selectedRecipe.baseRate * 100)}%`"
            >
              <span class="cw-rate-label">成功率</span>
              <i class="craft-rate__gauge cw-rate-gauge" aria-hidden="true">
                <i
                  class="craft-rate__gauge-fill"
                  :class="{ low: selectedRecipe.baseRate < 0.5 }"
                  :style="{ '--gauge': selectedRecipe.baseRate }"
                ></i>
              </i>
              <strong class="cw-rate-num tnum"
                >{{ Math.round(selectedRecipe.baseRate * 100) }}%</strong
              >
            </div>
            <p class="note cw-sheet-desc">
              {{
                selectedRecipe.description ||
                activeArt.description ||
                '择艺入炉，每次制作推进一月。'
              }}
            </p>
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
                selectedRecipe.action?.disabledReason ?? selectedRecipe.action?.label ?? '开炉制作'
              }}
            </button>
          </template>
          <p v-else class="note cw-sheet-desc">请于右侧择定配方。</p>
        </div>
      </aside>

      <div class="play-split-pane cw-pane">
        <SegmentedTabs
          :model-value="rightTab"
          :items="subTabs"
          aria-label="工作台卷目"
          @update:model-value="(id) => (rightTab = id as WorkbenchTab)"
        />

        <section v-show="rightTab === 'recipes'" class="play-card cw-list-card">
          <div class="cw-filter-bar">
            <input
              v-model="searchQuery"
              class="cw-search"
              type="search"
              data-testid="craft-recipe-search"
              placeholder="搜索配方或辅料…"
              aria-label="搜索配方"
            />
            <button
              type="button"
              class="wd-chip cw-filter-chip"
              :class="{ on: craftableOnly }"
              data-testid="craft-filter-craftable"
              :aria-pressed="craftableOnly"
              @click="craftableOnly = !craftableOnly"
            >
              仅看可制
            </button>
          </div>

          <div
            v-if="activeArt.id === 'dan' && scarPill.count > 0 && scarPill.path"
            class="cw-scar-card"
            data-testid="craft-clear-scar-card"
          >
            <div>
              <b>清道丹 · 祛道伤（当前 {{ scarPill.count }} 道）</b>
              <p class="note">{{ scarPill.path.desc }}（{{ scarPill.path.costText }}）</p>
            </div>
            <button
              class="btn sm"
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
              {{ scarPill.path.disabledReason ?? '炼丹祛伤' }}
            </button>
          </div>

          <div v-if="filteredRecipes.length" :id="`gp-recipes-${activeArt.id}`" class="cw-row-list">
            <article
              v-for="recipe in visibleItems(filteredRecipes, `craft-recipes-${activeArt.id}`)"
              :key="recipe.id"
              class="cw-recipe-row"
              :class="{ 'is-selected': selectedRecipe?.id === recipe.id }"
              @click="selectedRecipeId = recipe.id"
            >
              <div class="wd-item-art cw-row-art" aria-hidden="true">
                <SceneImage
                  v-if="craftProductSceneKey(activeArt.id, recipe.tier)"
                  :asset-key="craftProductSceneKey(activeArt.id, recipe.tier)!"
                  :alt="`${recipe.name}产物图`"
                />
                <ItemIcon v-else :id="recipe.id" :mark="recipe.name.slice(0, 1)" />
              </div>
              <div class="cw-row-main">
                <div class="cw-row-title">
                  <b>{{ recipe.name }}</b>
                  <span class="wd-badge gold">{{ recipe.level }}级</span>
                  <span
                    class="cw-row-rate tnum"
                    :class="{ low: recipe.baseRate < 0.5 }"
                    :aria-label="`基础成功率 ${Math.round(recipe.baseRate * 100)}%`"
                  >
                    {{ Math.round(recipe.baseRate * 100) }}%
                  </span>
                </div>
                <ul class="gp-materials note cw-row-mats">
                  <li
                    v-for="material in recipe.materials"
                    :key="material.id"
                    :class="{ err: material.owned < material.need }"
                  >
                    {{ material.name }} {{ material.owned }}/{{ material.need }}
                  </li>
                </ul>
              </div>
              <button
                class="btn sm cw-row-btn"
                type="button"
                :disabled="!canAct || !recipe.action || !!recipe.action?.disabledReason"
                :title="recipe.action?.disabledReason"
                @click.stop="emit('run', recipe.action)"
              >
                {{ recipe.action?.disabledReason ?? recipe.action?.label ?? '暂不可用' }}
              </button>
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
        </section>

        <section v-show="rightTab === 'books'" class="play-card cw-list-card">
          <div v-if="activeArt.books.length" :id="`gp-books-${activeArt.id}`" class="cw-row-list">
            <article
              v-for="book in visibleItems(activeArt.books, `craft-books-${activeArt.id}`)"
              :key="book.id"
              class="cw-book-row"
            >
              <div class="wd-item-art cw-row-art" aria-hidden="true">
                <ItemIcon :id="book.id" :mark="book.name.slice(0, 1)" />
              </div>
              <div class="cw-row-main">
                <div class="cw-row-title">
                  <b>{{ book.name }}</b>
                  <span class="wd-badge ink">
                    <i class="tier-dot" :class="bookTierDot(book.tier)"></i
                    >{{ bookTierLabel(book.tier) }}
                  </span>
                </div>
                <span class="note tnum">研习 {{ formatCount(book.price) }} 灵石</span>
              </div>
              <button
                class="btn ghost sm cw-row-btn"
                type="button"
                :disabled="!canAct || !book.action || !!book.action?.disabledReason"
                :title="book.action?.disabledReason"
                @click="emit('run', book.action)"
              >
                {{ book.action?.disabledReason ?? book.action?.label ?? '暂不可用' }}
              </button>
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
        </section>

        <section v-show="rightTab === 'spots'" class="play-card cw-list-card">
          <div v-if="craft.spots.length" id="gp-spots-grid" class="cw-row-list">
            <article
              v-for="spot in visibleItems(craft.spots, 'craft-spots')"
              :key="spot.id"
              class="cw-spot-row"
            >
              <div class="cw-spot-top">
                <div class="wd-item-art cw-row-art" aria-hidden="true">
                  <InkIcon name="gather" :size="22" />
                </div>
                <div class="cw-row-main">
                  <b>{{ spot.name }}</b>
                  <p class="note cw-spot-drops">可采：{{ spot.drops.join('、') }}</p>
                </div>
              </div>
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
                  class="btn sm cw-row-btn"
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
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cw-stage-column {
  justify-content: flex-start;
  overflow-y: auto;
  background: var(--panel-surface);
}
.cw-art-head {
  display: grid;
  gap: 6px;
  padding: 9px 10px 8px;
  border-bottom: 1px solid var(--edge-faint);
  background: var(--paper2);
}
.cw-art-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.cw-art-tab {
  display: grid;
  justify-items: center;
  gap: 1px;
  padding: 5px 2px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  line-height: 1.15;
}
.cw-art-tab b {
  font-size: 12.5px;
  font-weight: 600;
}
.cw-art-tab small {
  font-size: 10.5px;
  opacity: 0.85;
}
.cw-art-tab.on {
  border-color: var(--jade-deep);
  background: var(--jade-deep);
  color: var(--button-ink, #fff);
}
.cw-xp-strip {
  display: grid;
  gap: 3px;
}
.cw-xp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
}
.cw-stones {
  color: color-mix(in srgb, var(--gold) 74%, var(--strong));
  font-weight: 600;
}
.cw-xp-strip .wd-bar {
  height: 4px;
}
@keyframes cw-stage-drift {
  0% {
    transform: scale(1.01) translate3d(0, 0, 0);
  }
  100% {
    transform: scale(1.07) translate3d(1.2%, -1%, 0);
  }
}

@keyframes cw-furnace-shake {
  0%,
  100% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-5px);
  }
  55% {
    transform: translateX(4px);
  }
  80% {
    transform: translateX(-2px);
  }
}

@keyframes cw-float-banner {
  0% {
    opacity: 0;
    transform: translate(-50%, 10px) scale(0.92);
  }
  18% {
    opacity: 1;
    transform: translate(-50%, 0) scale(1.03);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -26px) scale(0.98);
  }
}

.cw-hero-stage {
  position: relative;
  flex: none;
  height: 224px;
  overflow: hidden;
  background: #1b221e;
}
.cw-hero-stage.is-craft-fail {
  animation: cw-furnace-shake 340ms ease-out;
}
.cw-stage-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
  opacity: 0.92;
}
.cw-stage-bg :deep(img) {
  animation: cw-stage-drift 18s ease-in-out infinite alternate;
}
.cw-flame-aura {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.45;
  transition: opacity 240ms ease;
}
.cw-hero-stage.is-flame-ember .cw-flame-aura {
  background: radial-gradient(circle at 76% 52%, rgba(226, 134, 72, 0.34), transparent 58%);
}
.cw-hero-stage.is-flame-jade .cw-flame-aura {
  background: radial-gradient(circle at 76% 52%, rgba(92, 188, 152, 0.34), transparent 58%);
}
.cw-hero-stage.is-flame-gold .cw-flame-aura {
  background: radial-gradient(circle at 76% 52%, rgba(240, 202, 114, 0.42), transparent 60%);
}
.cw-hero-stage.is-craft-success .cw-flame-aura {
  opacity: 0.92;
}
.cw-stage-fx {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}
.cw-env-pills {
  position: absolute;
  left: 10px;
  bottom: 18px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.cw-env-chip {
  padding: 1px 8px;
  border: 1px solid rgba(255, 246, 230, 0.28);
  border-radius: 999px;
  background: rgba(16, 24, 20, 0.68);
  backdrop-filter: blur(6px);
  color: #f6eedf;
  font-size: 10.5px;
  font-weight: 500;
}
.cw-result-float {
  position: absolute;
  left: 50%;
  top: 52%;
  z-index: 3;
  padding: 4px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.8px;
  white-space: nowrap;
  pointer-events: none;
  background: rgba(16, 22, 19, 0.86);
  border: 1px solid rgba(255, 244, 216, 0.42);
  color: #fffaf0;
  animation: cw-float-banner 1.45s ease-out forwards;
}
.cw-result-float.is-great {
  color: #ffe29e;
  border-color: rgba(242, 206, 128, 0.78);
}
.cw-result-float.is-success {
  color: #9ff0cc;
  border-color: rgba(122, 218, 178, 0.72);
}
.cw-result-float.is-fail {
  color: #ffaaa0;
  border-color: rgba(232, 114, 98, 0.72);
}
@media (prefers-reduced-motion: reduce) {
  .cw-stage-bg :deep(img),
  .cw-hero-stage.is-craft-fail,
  .cw-result-float {
    animation: none;
  }
}
.cw-stage-bg::after {
  display: none;
}
.cw-stage-scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(16, 22, 19, 0.36) 0%,
    rgba(16, 22, 19, 0.04) 40%,
    rgba(16, 22, 19, 0.42) 100%
  );
}
.cw-stage-pill {
  position: absolute;
  top: 10px;
  left: 50%;
  z-index: 1;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  max-width: calc(100% - 24px);
  padding: 3px 12px;
  white-space: nowrap;
}
.cw-stage-pill b {
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: var(--font-title);
  font-size: 13.5px;
  letter-spacing: 1px;
}
.cw-stage-pill span {
  color: var(--jade-deep);
  font-size: 11px;
  font-weight: 600;
}
.cw-float-slot {
  position: absolute;
  top: 50%;
  z-index: 1;
  transform: translateY(-48%);
  display: grid;
  justify-items: center;
  gap: 4px;
  width: 68px;
  padding: 7px 6px;
  border: 1px solid rgba(255, 250, 238, 0.46);
  border-radius: 12px;
  background: color-mix(in srgb, var(--paper) 74%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.2);
}
.cw-float-slot.is-left {
  left: 10px;
}
.cw-float-slot.is-right {
  right: 10px;
}
.cw-slot-art {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  overflow: hidden;
}
.cw-slot-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
}
.cw-slot-cap {
  color: var(--strong);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1px;
}
.cw-furnace-btn {
  border: 0;
  background: transparent;
  color: var(--strong);
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}
.cw-stat-pill {
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 18%, var(--paper));
  color: var(--jade-deep);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}
.cw-sheet {
  position: relative;
  z-index: 2;
  display: grid;
  gap: 9px;
  margin-top: -12px;
  padding: 13px 12px 12px;
  border-top: 1px solid var(--edge-faint);
  border-radius: 14px 14px 0 0;
  background: var(--panel-surface);
}
.cw-mat-list {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cw-mat-chip {
  padding: 2px 9px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--strong);
  font-size: 11.5px;
}
.cw-mat-chip.is-lack {
  border-color: color-mix(in srgb, var(--cinnabar) 44%, transparent);
  background: color-mix(in srgb, var(--cinnabar) 8%, var(--panel-surface));
  color: var(--cinnabar);
}
.cw-rate-capsule {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border: 1px solid color-mix(in srgb, var(--jade) 28%, var(--edge-faint));
  border-radius: 999px;
  background: var(--paper2);
}
.cw-rate-label {
  color: var(--muted);
  font-size: 11.5px;
}
.cw-rate-gauge {
  grid-column: auto !important;
}
.cw-rate-num {
  color: var(--jade-deep);
  font-size: 14px;
}
.cw-sheet-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}
.cw-craft-cta {
  width: 100%;
  min-height: 38px;
  border-radius: 999px;
}

.cw-list-card {
  display: grid;
  gap: 10px;
}
.cw-filter-bar {
  display: flex;
  align-items: center;
  gap: 7px;
}
.cw-search {
  flex: 1 1 140px;
  min-width: 0;
  padding: 5px 11px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
}
.cw-filter-chip {
  min-height: 28px;
  padding: 2px 10px;
  font-size: 12px;
  white-space: nowrap;
}
.cw-scar-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--cinnabar) 38%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--cinnabar) 7%, var(--paper));
}
.cw-scar-card b {
  font-size: 13px;
  color: var(--strong);
}
.cw-scar-card p {
  margin: 2px 0 0;
  font-size: 11.5px;
}
.cw-row-list {
  display: grid;
  gap: 7px;
  max-height: clamp(240px, 48vh, 420px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.cw-recipe-row,
.cw-book-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
}
.cw-recipe-row {
  cursor: pointer;
  transition: border-color 140ms ease;
}
.cw-recipe-row.is-selected {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 6%, var(--panel-surface));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--jade) 24%, transparent);
}
.cw-row-art {
  width: 40px !important;
  height: 40px !important;
  flex-basis: 40px !important;
  border-radius: 8px;
  overflow: hidden;
}
.cw-row-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
}
.cw-row-main {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.cw-row-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.cw-row-title b {
  color: var(--strong);
  font-size: 13px;
}
.cw-row-rate {
  margin-left: auto;
  color: var(--jade-deep);
  font-size: 12px;
  font-weight: 700;
}
.cw-row-rate.low {
  color: var(--cinnabar);
}
.cw-row-mats {
  gap: 2px 10px;
  font-size: 11.5px;
}
.cw-row-btn {
  min-height: 28px;
  padding: 3px 11px;
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
}
.cw-spot-row {
  display: grid;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
}
.cw-spot-top {
  display: flex;
  align-items: center;
  gap: 9px;
}
.cw-spot-top b {
  color: var(--strong);
  font-size: 13px;
}
.cw-spot-drops {
  margin: 2px 0 0;
  font-size: 11.5px;
}
.cw-spot-row .gp-gather {
  justify-content: space-between;
}
.cw-mat-lack-btn {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0;
  cursor: pointer;
  text-decoration: underline dotted;
}
.cw-source-panel {
  display: grid;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
  text-align: left;
}
.cw-source-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.cw-source-close {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  cursor: pointer;
}
.cw-source-list {
  display: grid;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cw-source-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font-size: 11.5px;
  line-height: 1.45;
}
.cw-source-name {
  color: var(--strong);
  font-weight: 600;
}
.cw-source-detail {
  flex: 1 1 140px;
  color: var(--muted);
}
.cw-source-go {
  flex: none;
}
.cw-source-empty {
  margin: 0;
  font-size: 11.5px;
  color: var(--muted);
}
.cw-yusuidan-note {
  margin: 0 0 8px;
  padding: 6px 10px;
  border-radius: var(--radius-soft);
  border: 1px dashed var(--edge);
  font-size: 12px;
}
</style>
