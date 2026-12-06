<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { fateChoices, fateInfo, toLegacyView, tribCounterView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
import SvgOrnament from './SvgOrnament.vue';
import EmptyState from './ui/EmptyState.vue';
import { comboArtKey } from '../plan-b-art';

const game = useGame();
const expanded = ref<Record<string, boolean>>({});
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const fate = computed(() => fateInfo(legacy.value));
const choices = computed(() => fateChoices(legacy.value));
/** S37：命格阶数 → 品阶色点（只映射真实 tier，不在列表里虚构品阶文案）。 */
function fateTierDot(tier: unknown): string {
  const rank = Math.max(1, Math.trunc(Number(tier) || 1));
  return (['tier-common', 'tier-good', 'tier-rare', 'tier-epic'] as const)[Math.min(3, rank - 1)];
}
const realmName = computed(() => {
  const realm = legacy.value.xRealm;
  const rows = Array.isArray(CONTENT.XIAN_REALMS) ? CONTENT.XIAN_REALMS : [];
  const row = rows[typeof realm === 'number' ? realm : 0] as Record<string, unknown> | undefined;
  return typeof row?.name === 'string' ? row.name : '未入道';
});
const tribRows = computed(
  () =>
    (Array.isArray(CONTENT.TRIBULATION) ? CONTENT.TRIBULATION : []) as Record<string, unknown>[],
);
const comboRows = computed(
  () => (Array.isArray(CONTENT.COMBOS) ? CONTENT.COMBOS : []) as Record<string, unknown>[],
);
const comboConditions: Record<string, string> = {
  foeBurn: '敌人灼烧',
  seq: '雷剑连续衔接',
  foeWeaken: '敌人受压制',
  foeShred: '敌人破甲',
  hpHigh: '我方气血充足',
  hpLow: '我方气血低落',
  wasGuard: '前招为守势',
  foeCalm: '敌人被镇压',
};
function comboCondition(value: unknown): string {
  const key = String(value ?? '');
  return comboConditions[key] ?? key;
}
const tribCounters = computed(() =>
  Object.fromEntries(
    tribRows.value.map((row) => [
      String(row.id),
      tribCounterView(legacy.value, String(row.id), CONTENT),
    ]),
  ),
);
const currentTrib = computed(() => {
  const value = legacy.value.trib;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
});
const gongfaName = computed(() => {
  const id = legacy.value.daogong;
  const rows = Array.isArray(CONTENT.GONGFA) ? CONTENT.GONGFA : [];
  const row = rows.find((item) => (item as Record<string, unknown>).id === id) as
    Record<string, unknown> | undefined;
  return typeof row?.name === 'string' ? row.name : typeof id === 'string' ? id : '未定';
});
const quench = computed(() => legacy.value.quench ?? 0);
const artsCount = computed(() => (Array.isArray(legacy.value.arts) ? legacy.value.arts.length : 0));
const sectName = computed(() => {
  const sect = legacy.value.sect;
  return sect && typeof sect === 'object' ? '已入宗门' : '散修';
});
const discipleCount = computed(() =>
  Array.isArray(legacy.value.disciples) ? legacy.value.disciples.length : 0,
);
const fixedCost = computed(() => (fate.value?.id === 'fuxin' ? 15 : 0));
const fruit = computed(() => {
  const value = legacy.value.daoFruit;
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
});

function canRun(name: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(name);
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

function run(name: 'do_fateadv' | 'do_faterr'): void {
  if (!canRun(name)) return;
  game.dispatch('world-action', { name, args: [] });
}
</script>

<template>
  <section class="build-panel" aria-label="构筑面板">
    <SvgOrnament name="corner_bamboo" class="bp-corner" />
    <header class="bp-heading">
      <div>
        <h2>构筑 · {{ realmName }}</h2>
        <p class="note">命格的代价、天劫的缺口与每月开销，共同构成这条修行路。</p>
      </div>
      <span class="bp-balance"
        >灵石 {{ Math.round(Number(legacy.stones ?? 0)).toLocaleString('zh-CN') }}</span
      >
    </header>

    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <section class="bp-section wd-section" aria-labelledby="bp-fate">
      <header class="bp-section-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="bp-fate">命格</h3>
        </div>
        <div class="wd-section-head-right">
          <span v-if="fate" class="wd-badge gold">
            <i class="tier-dot" :class="fateTierDot(fate.tier)"></i>{{ fate.tier }} 阶
          </span>
          <span v-else class="wd-badge ink">{{ choices.length }} 候选</span>
        </div>
      </header>
      <div class="wd-section-body">
        <template v-if="fate">
          <dl class="bp-facts">
            <dt>道痕</dt>
            <dd>{{ fate.name }} · {{ fate.tier }} 阶</dd>
            <dt>收益</dt>
            <dd class="ok">{{ fate.gain }}</dd>
            <dt>代价</dt>
            <dd class="err">{{ fate.cost }}</dd>
          </dl>
          <div class="bp-actions">
            <button
              type="button"
              class="btn"
              :disabled="!canRun('do_fateadv') || !fate.canAdvance"
              :title="
                fate.canAdvance ? fate.advanceRequirement : `进阶需：${fate.advanceRequirement}`
              "
              @click="run('do_fateadv')"
            >
              {{
                fate.canAdvance
                  ? `进阶 · ${fate.advanceRequirement}`
                  : `进阶需：${fate.advanceRequirement}`
              }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="!canRun('do_faterr') || !fate.canReroll"
              @click="run('do_faterr')"
            >
              {{ fate.canReroll ? '重悟 · 一旬 · 修为散七成' : '重悟已用' }}
            </button>
          </div>
        </template>
        <template v-else>
          <p class="note">
            尚未择痕。下一次跨大境界破境后，可从以下候选中选择；重悟时候选会随本世行为重排。
          </p>
          <div id="bp-choices-grid" class="bp-choice-grid">
            <article
              v-for="choice in visibleItems(choices, 'fate-choices')"
              :key="choice.id"
              class="panel"
            >
              <b>{{ choice.name }}</b>
              <p class="ok">{{ choice.gain }}</p>
              <p class="err">{{ choice.cost }}</p>
            </article>
          </div>
          <div v-if="choices.length > 8" class="bp-disclosure">
            <button
              class="bp-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('fate-choices')"
              aria-controls="bp-choices-grid"
              @click="toggleExpanded('fate-choices')"
            >
              {{ isExpanded('fate-choices') ? '收起' : '展开全部' }}
            </button>
          </div>
        </template>
      </div>
    </section>

    <section class="bp-section wd-section" aria-labelledby="bp-trib">
      <header class="bp-section-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="bp-trib">天劫</h3>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge ink">{{ tribRows.length }} 类</span>
        </div>
      </header>
      <div class="wd-section-body">
        <p v-if="currentTrib" class="note">
          当前劫类：<b>{{ currentTrib.name }}</b
          >。破境准备页可查克法、缺口与成功率。
        </p>
        <p v-else class="note">跨大境时方至。劫类由境界固定池与本世行为权重共同决定。</p>
        <div id="bp-trib-grid" class="bp-trib-grid">
          <article
            v-for="row in visibleItems(tribRows, 'tribulations')"
            :key="String(row.id)"
            class="panel"
          >
            <b>{{ row.name }}</b>
            <span class="note">{{ row.test }}</span>
            <p class="note">{{ row.desc }}</p>
            <small class="note">{{ tribCounters[String(row.id)]?.text }}</small>
            <small v-if="tribCounters[String(row.id)]?.gap" class="wd-badge cinnabar">
              缺口：{{ tribCounters[String(row.id)]?.gap }}
            </small>
          </article>
        </div>
        <div v-if="tribRows.length > 8" class="bp-disclosure">
          <button
            class="bp-disclosure-button btn ghost sm"
            type="button"
            :aria-expanded="isExpanded('tribulations')"
            aria-controls="bp-trib-grid"
            @click="toggleExpanded('tribulations')"
          >
            {{ isExpanded('tribulations') ? '收起' : '展开全部' }}
          </button>
        </div>
      </div>
    </section>

    <section class="bp-section wd-section" aria-labelledby="bp-combos">
      <header class="bp-section-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="bp-combos">连招谱</h3>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge ink">{{ comboRows.length }} 式</span>
        </div>
      </header>
      <div class="wd-section-body">
        <p class="note">前招与后招在战术时钟窗口内衔接，满足各自条件后触发。</p>
        <div id="bp-combo-grid" class="bp-combo-grid">
          <article
            v-for="row in visibleItems(comboRows, 'combos')"
            :key="String(row.id)"
            class="panel"
          >
            <div class="bp-combo-title">
              <PlanBArt
                :art-key="comboArtKey(String(row.id))"
                :label="String(row.name ?? row.id)"
                size="sm"
              />
              <b>{{ row.name }}</b>
            </div>
            <span class="note"
              >{{ row.prev }} →
              {{ row.cur ?? (row.curKind === 'sword' ? '剑属术法' : row.curKind) }}</span
            >
            <p class="note">{{ row.text }}</p>
            <small class="wd-badge ink">触发：{{ comboCondition(row.cond) }}</small>
          </article>
        </div>
        <div v-if="comboRows.length > 8" class="bp-disclosure">
          <button
            class="bp-disclosure-button btn ghost sm"
            type="button"
            :aria-expanded="isExpanded('combos')"
            aria-controls="bp-combo-grid"
            @click="toggleExpanded('combos')"
          >
            {{ isExpanded('combos') ? '收起' : '展开全部' }}
          </button>
        </div>
        <!-- 空态在构筑页内：按 C 线约束不外跳 play/base/build 自身，CTA 落百工页的术法装配入口。 -->
        <EmptyState v-if="!comboRows.length" copy-key="empty.lianzhao" title="连招未谱">
          <p>连招未谱，前后招未接。</p>
        </EmptyState>
      </div>
    </section>

    <section v-if="fruit" class="bp-section wd-section" aria-labelledby="bp-fruit">
      <header class="bp-section-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="bp-fruit">百世道果</h3>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge gold">上世 {{ fruit.score ?? 0 }}</span>
        </div>
      </header>
      <div class="wd-section-body">
        <dl class="bp-facts">
          <dt>道果</dt>
          <dd>{{ fruit.label ?? '无名' }} · 上世分量 {{ fruit.score ?? 0 }}</dd>
          <dt>记取</dt>
          <dd>{{ fruit.note ?? '世界记得你。' }}</dd>
          <dt v-if="fruit.npcName">旧部</dt>
          <dd v-if="fruit.npcName">
            {{ fruit.npcName }}{{ fruit.schoolName ? ` · ${fruit.schoolName}` : '' }}
          </dd>
          <dt v-if="fruit.templeName">旧庙</dt>
          <dd v-if="fruit.templeName">
            {{ fruit.templeName }}{{ fruit.temple ? ' · 每月香火 −15' : '' }}
          </dd>
          <dt v-if="fruit.enemyName">旧怨</dt>
          <dd v-if="fruit.enemyName">{{ fruit.enemyName }}</dd>
        </dl>
      </div>
    </section>

    <section class="bp-section wd-section" aria-labelledby="bp-loadout">
      <header class="bp-section-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="bp-loadout">功法与靠山</h3>
        </div>
      </header>
      <div class="wd-section-body">
        <dl class="bp-facts">
          <dt>道基</dt>
          <dd>{{ gongfaName }}</dd>
          <dt>淬体</dt>
          <dd>{{ quench }} 阶</dd>
          <dt>法宝</dt>
          <dd>{{ artsCount }} 件</dd>
          <dt>靠山</dt>
          <dd>{{ sectName }} · 门下 {{ discipleCount }} 人</dd>
          <dt>月账</dt>
          <dd>{{ fixedCost ? `负薪问道 ${fixedCost} 灵石` : '暂无命格固定开销' }}</dd>
        </dl>
      </div>
    </section>
  </section>
</template>

<style scoped>
.build-panel {
  position: relative;
  min-width: 0;
}
.bp-corner {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 30px;
  height: 30px;
  pointer-events: none;
}
.bp-heading {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
}
.bp-heading h2,
.bp-section h3 {
  margin: 0;
}
.bp-heading p {
  margin: 4px 0 0;
}
.bp-balance {
  flex: none;
  font-variant-numeric: tabular-nums;
}
.bp-section {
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
.bp-facts {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 8px 12px;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.bp-facts dt {
  min-width: 0;
}
.bp-facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.bp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.bp-choice-grid,
.bp-trib-grid,
.bp-combo-grid {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}
.bp-choice-grid {
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
}
.bp-trib-grid {
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
}
.bp-combo-grid {
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
}
.bp-choice-grid > .panel,
.bp-trib-grid > .panel,
.bp-combo-grid > .panel {
  margin-top: 0;
}
.bp-choice-grid article,
.bp-trib-grid article,
.bp-combo-grid article {
  min-width: 0;
  padding: 10px;
}
.bp-choice-grid p,
.bp-trib-grid p,
.bp-combo-grid p {
  margin: 6px 0 0;
}
.bp-trib-grid span,
.bp-trib-grid small,
.bp-combo-grid span,
.bp-combo-grid small {
  display: block;
  margin-top: 4px;
}
.bp-combo-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bp-disclosure {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.bp-disclosure-button {
  width: auto;
  min-width: 96px;
}
@media (max-width: 560px) {
  .bp-heading {
    display: block;
  }
  .bp-heading span {
    display: block;
    margin-top: 8px;
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .bp-disclosure-button {
    min-height: 44px;
  }
}
/* S45 满幅多列化：≥1440 构筑各节并排 2 列（命格/劫层/组合/道果/装配），
   标题跨满行；纵向高度约减半，功能不再全靠滑动。 */
@media (min-width: 1440px) {
  .build-panel {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    align-items: start;
  }
  .bp-heading {
    grid-column: 1 / -1;
  }
  .bp-section {
    margin-top: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .build-panel,
  .build-panel .panel,
  .build-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
