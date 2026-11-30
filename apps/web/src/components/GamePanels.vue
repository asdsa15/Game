<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';
import FurnaceAnimation from './FurnaceAnimation.vue';
import {
  buildCraftModel,
  buildMarketModel,
  buildSectModel,
  type MarketCategory,
  type PanelAction,
} from './panel-model';

type PanelTab = 'market' | 'craft' | 'sect';
type MarketFilter = MarketCategory | 'all';

const game = useGame();
const tab = ref<PanelTab>('market');
const marketFilter = ref<MarketFilter>('all');
const craftArt = ref('dan');
const furnaceOpen = ref(false);
let furnaceTimer: ReturnType<typeof setTimeout> | null = null;

const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const market = computed(() => buildMarketModel(legacy.value));
const craft = computed(() => buildCraftModel(legacy.value));
const sect = computed(() => buildSectModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const shownBuy = computed(() =>
  marketFilter.value === 'all'
    ? market.value.buy
    : market.value.buy.filter((item) => item.category === marketFilter.value),
);
const activeArt = computed(
  () => craft.value.arts.find((art) => art.id === craftArt.value) ?? craft.value.arts[0],
);
const tabs: { id: PanelTab; label: string }[] = [
  { id: 'market', label: '坊市' },
  { id: 'craft', label: '四艺' },
  { id: 'sect', label: '宗门' },
];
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

onBeforeUnmount(() => {
  if (furnaceTimer) clearTimeout(furnaceTimer);
});
</script>

<template>
  <section class="game-panels" aria-label="玩法面板">
    <nav class="gp-tabs" aria-label="玩法分类">
      <button
        v-for="item in tabs"
        :key="item.id"
        type="button"
        :class="{ on: tab === item.id }"
        :aria-pressed="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </nav>

    <p v-if="game.error" class="gp-message err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="gp-message ok" role="status">{{ game.notice }}</p>
    <p v-if="!canAct" class="gp-message note">当前阶段不可执行世界动作。</p>

    <div v-if="tab === 'market'" class="gp-page">
      <header class="gp-heading">
        <div>
          <h3>坊市</h3>
          <p class="gp-note">明码标价，卖出按基准价六成折算。</p>
        </div>
        <span class="gp-balance"
          >灵石 <b>{{ format(market.stones) }}</b></span
        >
      </header>

      <section class="gp-section" aria-labelledby="gp-buy-title">
        <div class="gp-section-head">
          <h4 id="gp-buy-title">购入</h4>
          <div class="gp-filters" aria-label="购入分类">
            <button
              v-for="item in marketFilters"
              :key="item.id"
              type="button"
              :class="{ on: marketFilter === item.id }"
              @click="marketFilter = item.id"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
        <div v-if="shownBuy.length" class="gp-card-grid">
          <article v-for="item in shownBuy" :key="item.id" class="gp-card">
            <div class="gp-card-title">
              <b>{{ item.name }}</b>
              <span class="gp-tag">{{ categoryNames[item.category] }}</span>
            </div>
            <p v-if="item.description" class="gp-desc">{{ item.description }}</p>
            <p v-else class="gp-desc gp-note">暂无说明</p>
            <div class="gp-card-foot">
              <span
                >售价 <b>{{ format(item.price) }}</b> 灵石</span
              >
              <span v-if="item.owned" class="gp-note">持有 {{ item.owned }}</span>
            </div>
            <button
              class="gp-button"
              type="button"
              :disabled="!canAct || !!item.disabledReason"
              :title="item.disabledReason"
              @click="run({ name: 'do_buy', args: [item.id], label: `购买${item.name}`, hint: '' })"
            >
              {{ item.disabledReason ?? '购入' }}
            </button>
          </article>
        </div>
        <p v-else class="gp-empty">此类货物暂未上架。</p>
      </section>

      <section class="gp-section" aria-labelledby="gp-sell-title">
        <div class="gp-section-head">
          <h4 id="gp-sell-title">出售行囊</h4>
          <span class="gp-note">每次一件</span>
        </div>
        <div v-if="market.sell.length" class="gp-card-grid">
          <article v-for="item in market.sell" :key="`${item.category}:${item.id}`" class="gp-card">
            <div class="gp-card-title">
              <b>{{ item.name }}</b>
              <span class="gp-tag">{{ categoryNames[item.category] }} ×{{ item.count }}</span>
            </div>
            <div class="gp-card-foot">
              <span
                >回收 <b>{{ format(item.unitPrice) }}</b> 灵石</span
              >
            </div>
            <button
              class="gp-button ghost"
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
              卖出
            </button>
          </article>
        </div>
        <p v-else class="gp-empty">行囊中没有可出售的物品。</p>
      </section>
    </div>

    <div v-else-if="tab === 'craft'" class="gp-page">
      <header class="gp-heading">
        <div>
          <h3>四艺</h3>
          <p class="gp-note">研习技艺、开炉制作；每次制作推进一月。</p>
        </div>
        <div class="gp-furnace-wrap">
          <button
            class="gp-furnace"
            type="button"
            :aria-pressed="furnaceOpen"
            :aria-label="furnaceOpen ? '合上炼炉' : '打开炼炉'"
            @click="furnaceOpen = !furnaceOpen"
          >
            <FurnaceAnimation :open="furnaceOpen" />
            <span>{{ furnaceOpen ? '合炉' : '开炉' }}</span>
          </button>
        </div>
        <span class="gp-balance"
          >灵石 <b>{{ format(market.stones) }}</b></span
        >
      </header>

      <div v-if="craft.arts.length" class="gp-art-grid">
        <button
          v-for="art in craft.arts"
          :key="art.id"
          type="button"
          class="gp-art-card"
          :class="{ on: activeArt?.id === art.id }"
          @click="craftArt = art.id"
        >
          <b>{{ art.name }}</b>
          <span>{{ art.level }} 级</span>
          <small>{{ art.experience }} / {{ art.nextNeed ?? '圆满' }} 技艺</small>
        </button>
      </div>
      <p v-else class="gp-empty">技艺内容尚未载入。</p>

      <template v-if="activeArt">
        <section class="gp-section">
          <div class="gp-section-head">
            <h4>{{ activeArt.name }} · {{ activeArt.level }} 级</h4>
            <span class="gp-note">
              技艺 {{ activeArt.experience }} /
              {{ activeArt.nextNeed ?? '圆满' }}
            </span>
          </div>
          <p class="gp-note">
            {{ activeArt.description }}
            <span v-if="activeArt.statName">
              · {{ activeArt.statName }} {{ activeArt.statValue }}
            </span>
          </p>

          <h5 class="gp-subtitle">制作</h5>
          <div v-if="activeArt.recipes.length" class="gp-recipe-list">
            <article v-for="recipe in activeArt.recipes" :key="recipe.id" class="gp-recipe">
              <div class="gp-card-title">
                <b>{{ recipe.name }}</b>
                <span class="gp-tag">参考 {{ recipe.level }} 级</span>
              </div>
              <p v-if="recipe.description" class="gp-desc">{{ recipe.description }}</p>
              <p class="gp-note">基础成功率 {{ format(recipe.baseRate * 100) }}%</p>
              <ul class="gp-materials">
                <li
                  v-for="material in recipe.materials"
                  :key="material.id"
                  :class="{ missing: material.owned < material.need }"
                >
                  {{ material.name }} {{ material.owned }} / {{ material.need }}
                </li>
              </ul>
              <button
                class="gp-button"
                type="button"
                :disabled="!canAct || !recipe.action || !!recipe.action?.disabledReason"
                :title="recipe.action?.disabledReason"
                @click="run(recipe.action)"
              >
                {{ recipe.action?.disabledReason ?? recipe.action?.label ?? '暂不可用' }}
              </button>
            </article>
          </div>
          <p v-else class="gp-empty">此艺尚无配方。</p>

          <h5 class="gp-subtitle">研习</h5>
          <div v-if="activeArt.books.length" class="gp-card-grid">
            <article v-for="book in activeArt.books" :key="book.id" class="gp-card">
              <div class="gp-card-title">
                <b>{{ book.name }}</b>
                <span class="gp-tag">{{ book.tier }}</span>
              </div>
              <div class="gp-card-foot">
                <span>研习 {{ format(book.price) }} 灵石</span>
              </div>
              <button
                class="gp-button ghost"
                type="button"
                :disabled="!canAct || !book.action || !!book.action?.disabledReason"
                :title="book.action?.disabledReason"
                @click="run(book.action)"
              >
                {{ book.action?.disabledReason ?? book.action?.label ?? '暂不可用' }}
              </button>
            </article>
          </div>
          <p v-else class="gp-empty">此艺尚无典籍。</p>
        </section>

        <section class="gp-section">
          <h4>采集</h4>
          <div v-if="craft.spots.length" class="gp-card-grid">
            <article v-for="spot in craft.spots" :key="spot.id" class="gp-card">
              <div class="gp-card-title">
                <b>{{ spot.name }}</b>
              </div>
              <p class="gp-desc">可采：{{ spot.drops.join('、') }}</p>
              <div class="gp-actions">
                <button
                  class="gp-button"
                  type="button"
                  :disabled="!canAct || !spot.once"
                  @click="run(spot.once)"
                >
                  {{ spot.once?.label ?? '暂不可用' }}
                </button>
                <button
                  class="gp-button ghost"
                  type="button"
                  :disabled="!canAct || !spot.all"
                  @click="run(spot.all)"
                >
                  {{ spot.all?.label ?? '暂不可用' }}
                </button>
              </div>
            </article>
          </div>
          <p v-else class="gp-empty">当前内容未开放采集地点，制作与研习不受影响。</p>
        </section>
      </template>
    </div>

    <div v-else class="gp-page">
      <header class="gp-heading">
        <div>
          <h3>宗门</h3>
          <p class="gp-note">领取差事积累贡献，换取术法或晋升职位。</p>
        </div>
      </header>

      <template v-if="sect.joined">
        <dl class="gp-facts">
          <dt>宗门</dt>
          <dd>{{ sect.name }}</dd>
          <dt>职位</dt>
          <dd>{{ sect.rankName }}</dd>
          <dt>所属</dt>
          <dd>
            {{ sect.hallName }}<span v-if="sect.peakName !== '—'"> · {{ sect.peakName }}</span>
          </dd>
          <dt>贡献</dt>
          <dd>{{ format(sect.contribution) }}</dd>
          <dt v-if="sect.nextRankName">晋升</dt>
          <dd v-if="sect.nextRankName">
            {{ sect.nextRankName }} · 需 {{ sect.nextRankNeed }} 贡献
          </dd>
        </dl>
        <p v-if="sect.rankDescription" class="gp-note">{{ sect.rankDescription }}</p>
        <button
          class="gp-button gp-wide"
          type="button"
          :disabled="!canAct || !sect.promotion || !!sect.promotion?.disabledReason"
          :title="sect.promotion?.disabledReason"
          @click="run(sect.promotion)"
        >
          {{ sect.promotion?.disabledReason ?? sect.promotion?.label ?? '暂不可用' }}
        </button>

        <section class="gp-section">
          <h4>宗门差事</h4>
          <div v-if="sect.tasks.length" class="gp-card-grid">
            <article v-for="task in sect.tasks" :key="task.id" class="gp-card">
              <div class="gp-card-title">
                <b>{{ task.name }}</b>
                <span class="gp-tag">贡献 +{{ task.contribution }}</span>
              </div>
              <p v-if="task.description" class="gp-desc">{{ task.description }}</p>
              <p class="gp-note">受伤风险 {{ format(task.risk * 100) }}%</p>
              <button
                class="gp-button"
                type="button"
                :disabled="!canAct || !task.action"
                @click="run(task.action)"
              >
                {{ task.action?.label ?? '暂不可用' }}
              </button>
            </article>
          </div>
          <p v-else class="gp-empty">宗门暂无可领取的差事。</p>
        </section>

        <section class="gp-section">
          <h4>贡献换术法</h4>
          <div v-if="sect.skills.length" class="gp-card-grid">
            <article v-for="skill in sect.skills" :key="skill.id" class="gp-card">
              <div class="gp-card-title">
                <b>{{ skill.name }}</b>
                <span class="gp-tag">{{ skill.level }}</span>
              </div>
              <div class="gp-card-foot">
                <span>需 {{ format(skill.price) }} 贡献</span>
              </div>
              <button
                class="gp-button ghost"
                type="button"
                :disabled="!canAct || !skill.action || !!skill.action?.disabledReason"
                :title="skill.action?.disabledReason"
                @click="run(skill.action)"
              >
                {{ skill.action?.disabledReason ?? skill.action?.label ?? '暂不可用' }}
              </button>
            </article>
          </div>
          <p v-else class="gp-empty">藏经阁暂无可换取术法。</p>
        </section>
      </template>
      <div v-else class="gp-empty gp-sect-empty">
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
  color: var(--ink);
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
  border-bottom: 1px solid var(--edge);
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.gp-tabs button,
.gp-filters button {
  border: 1px solid var(--edge);
  border-radius: 6px;
  background: #fffdf8;
  color: var(--muted);
  padding: 6px 15px;
  cursor: pointer;
}
.gp-tabs button.on,
.gp-filters button.on {
  color: #fff;
  border-color: var(--jade-deep);
  background: var(--jade-deep);
}
.gp-page {
  min-width: 0;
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
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: 11px;
  cursor: pointer;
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
.gp-section h4 {
  margin: 0;
  color: var(--jade-deep);
  letter-spacing: 3px;
}
.gp-heading p,
.gp-section p {
  margin: 4px 0 0;
}
.gp-balance {
  flex: none;
  padding: 4px 10px;
  border-radius: 5px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 13px;
}
.gp-balance b {
  color: var(--cinnabar);
}
.gp-section {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--edge);
  min-width: 0;
}
.gp-section-head {
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.gp-card-grid,
.gp-art-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.gp-card,
.gp-recipe,
.gp-art-card {
  min-width: 0;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: #fffdf8;
  padding: 12px;
}
.gp-art-card {
  display: grid;
  gap: 2px;
  text-align: left;
  color: var(--ink);
  cursor: pointer;
}
.gp-art-card.on {
  border-color: var(--jade);
  background: #f7fbf8;
}
.gp-art-card b {
  color: var(--jade-deep);
}
.gp-art-card span,
.gp-art-card small {
  color: var(--muted);
  font-size: 12px;
}
.gp-card-title {
  flex-wrap: wrap;
}
.gp-card-title b {
  overflow-wrap: anywhere;
}
.gp-tag {
  flex: none;
  border-radius: 4px;
  background: var(--paper2);
  color: var(--muted);
  padding: 0 6px;
  font-size: 11px;
}
.gp-desc {
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.gp-card-foot {
  flex-wrap: wrap;
  margin: 8px 0;
  font-size: 13px;
}
.gp-card-foot b {
  color: var(--cinnabar);
}
.gp-button {
  width: 100%;
  margin-top: 8px;
  border: 1px solid var(--jade-deep);
  border-radius: 5px;
  background: var(--jade-deep);
  color: #fff;
  padding: 6px 10px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.gp-button.ghost {
  color: var(--jade-deep);
  background: transparent;
}
.gp-button:disabled {
  border-color: var(--edge);
  background: var(--paper2);
  color: var(--muted);
  cursor: not-allowed;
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
  flex: 1 1 120px;
}
.gp-subtitle {
  margin: 16px 0 8px;
  color: var(--muted);
  letter-spacing: 2px;
}
.gp-recipe-list {
  display: grid;
  gap: 10px;
}
.gp-materials {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 12px;
}
.gp-materials .missing {
  color: var(--cinnabar);
}
.gp-facts {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 7px 12px;
  margin: 0 0 12px;
}
.gp-facts dt {
  color: var(--muted);
}
.gp-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.gp-message {
  margin: 0 0 10px;
  padding: 7px 10px;
  border-radius: 5px;
  background: var(--paper2);
}
.gp-message.err {
  color: var(--cinnabar);
}
.gp-message.ok {
  color: var(--jade-deep);
}
.gp-empty {
  border: 1px dashed var(--edge);
  border-radius: 7px;
  padding: 20px 14px;
  color: var(--muted);
  text-align: center;
}
.gp-sect-empty {
  margin-top: 20px;
}
.gp-sect-empty b {
  color: var(--jade-deep);
  letter-spacing: 2px;
}
.gp-sect-empty p {
  margin-bottom: 0;
}
.gp-note {
  color: var(--muted);
  font-size: 12px;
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
  }
}
</style>
