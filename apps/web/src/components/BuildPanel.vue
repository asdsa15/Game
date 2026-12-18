<script setup lang="ts">
/** 构筑面板：顶部常驻道基与靠山胶囊，下方以分段页签 + 左图鉴右详卡呈现，告别长滚轮。 */
import { computed, ref, watch } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { fateChoices, fateInfo, toLegacyView, tribCounterView, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
import SvgOrnament from './SvgOrnament.vue';
import EmptyState from './ui/EmptyState.vue';
import MasterDetailFrame from './ui/MasterDetailFrame.vue';
import SegmentedTabs, { type SegmentedTabItem } from './ui/SegmentedTabs.vue';
import { comboArtKey } from '../plan-b-art';

const game = useGame();
const activeTab = ref<'fate' | 'trib' | 'combos' | 'fruit'>('fate');
const selectedFateId = ref('');
const selectedTribId = ref('');
const selectedComboId = ref('');

const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const fate = computed(() => fateInfo(legacy.value));
const choices = computed(() => fateChoices(legacy.value));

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
function comboCurLabel(row: Record<string, unknown>): string {
  return String(row.cur ?? (row.curKind === 'sword' ? '剑属术法' : (row.curKind ?? '')));
}

const tribCounters = computed(() =>
  Object.fromEntries(
    tribRows.value.map((row) => [
      String(row.id),
      tribCounterView(legacy.value, String(row.id), CONTENT),
    ]),
  ),
);
const tribGapCount = computed(
  () => tribRows.value.filter((row) => !!tribCounters.value[String(row.id)]?.gap).length,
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

const activeFateChoice = computed(
  () => choices.value.find((item) => item.id === selectedFateId.value) ?? choices.value[0] ?? null,
);
const activeTrib = computed(() => {
  const pinned = currentTrib.value ? String(currentTrib.value.id ?? '') : '';
  return (
    tribRows.value.find((row) => String(row.id) === selectedTribId.value) ??
    tribRows.value.find((row) => String(row.id) === pinned) ??
    tribRows.value[0] ??
    null
  );
});
const activeCombo = computed(
  () =>
    comboRows.value.find((row) => String(row.id) === selectedComboId.value) ??
    comboRows.value[0] ??
    null,
);

const tabItems = computed<SegmentedTabItem[]>(() => {
  const items: SegmentedTabItem[] = [
    {
      id: 'fate',
      label: '命格',
      badge: fate.value ? `${fate.value.tier}阶` : choices.value.length,
      tone: fate.value ? 'gold' : 'ink',
    },
    {
      id: 'combos',
      label: '连招谱',
      badge: comboRows.value.length,
      tone: 'jade',
    },
    {
      id: 'trib',
      label: '天劫',
      badge: tribGapCount.value ? `${tribGapCount.value}缺口` : tribRows.value.length,
      tone: tribGapCount.value ? 'cinnabar' : 'ink',
    },
  ];
  if (fruit.value) {
    items.push({
      id: 'fruit',
      label: '百世道果',
      badge: String(fruit.value.score ?? 0),
      tone: 'gold',
    });
  }
  return items;
});

watch(fruit, (val) => {
  if (!val && activeTab.value === 'fruit') activeTab.value = 'fate';
});

function canRun(name: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(name);
}

function run(name: 'do_fateadv' | 'do_faterr'): void {
  if (!canRun(name)) return;
  game.dispatch('world-action', { name, args: [] });
}
</script>

<template>
  <section class="build-panel play-card" aria-label="构筑面板">
    <SvgOrnament name="corner_bamboo" class="bp-corner" />
    <header class="bp-head">
      <div class="bp-title-row">
        <span class="eyebrow">构筑</span>
        <h2>{{ realmName }}</h2>
        <span class="wd-badge gold tnum">
          灵石 {{ Math.round(Number(legacy.stones ?? 0)).toLocaleString('zh-CN') }}
        </span>
      </div>
      <dl class="bp-summary" aria-label="功法与靠山">
        <div>
          <dt>道基</dt>
          <dd :title="gongfaName">{{ gongfaName }}</dd>
        </div>
        <div>
          <dt>淬体</dt>
          <dd class="tnum">{{ quench }} 阶</dd>
        </div>
        <div>
          <dt>法宝</dt>
          <dd class="tnum">{{ artsCount }} 件</dd>
        </div>
        <div>
          <dt>靠山</dt>
          <dd>{{ sectName }} · {{ discipleCount }}人</dd>
        </div>
        <div>
          <dt>月账</dt>
          <dd>{{ fixedCost ? `−${fixedCost} 灵石` : '无固定开销' }}</dd>
        </div>
      </dl>
    </header>

    <p v-if="game.error" class="err bp-err" role="alert">{{ game.error }}</p>

    <div class="bp-bar">
      <SegmentedTabs
        :model-value="activeTab"
        :items="tabItems"
        aria-label="构筑分卷"
        @update:model-value="activeTab = $event as 'fate' | 'trib' | 'combos' | 'fruit'"
      />
      <span v-if="activeTab === 'trib' && currentTrib" class="wd-badge cinnabar">
        临劫：{{ currentTrib.name }}
      </span>
      <span v-else-if="activeTab === 'fate' && !fate" class="note">跨大境破境后可择一道痕</span>
      <span v-else-if="activeTab === 'combos'" class="note">点选招式查看衔接与触发条件</span>
    </div>

    <div v-if="activeTab === 'fate'" class="bp-stage" role="tabpanel" aria-label="命格">
      <div v-if="fate" class="bp-fate-active">
        <div class="bp-fate-head">
          <div>
            <span class="eyebrow">已证道痕</span>
            <h3>{{ fate.name }}</h3>
          </div>
          <span class="wd-badge gold">
            <i class="tier-dot" :class="fateTierDot(fate.tier)"></i>{{ fate.tier }} 阶
          </span>
        </div>
        <dl class="bp-facts">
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
            data-testid="fate-reroll"
            :disabled="!canRun('do_faterr') || !fate.canReroll"
            @click="run('do_faterr')"
          >
            {{ fate.canReroll ? '重悟 · 一旬 · 修为散七成' : '重悟已用' }}
          </button>
        </div>
      </div>
      <MasterDetailFrame v-else aside-width="290px" max-height="248px" aria-label="候选命格">
        <template #list>
          <div class="bp-tile-grid">
            <button
              v-for="choice in choices"
              :key="choice.id"
              type="button"
              class="bp-tile"
              :class="{ 'is-active': activeFateChoice?.id === choice.id }"
              @click="selectedFateId = choice.id"
            >
              <b>{{ choice.name }}</b>
              <small class="ok">{{ choice.gain }}</small>
            </button>
          </div>
        </template>
        <template #detail>
          <template v-if="activeFateChoice">
            <div class="bp-detail-head">
              <span class="wd-badge ink">候选道痕</span>
              <h3>{{ activeFateChoice.name }}</h3>
            </div>
            <dl class="bp-detail-dl">
              <div>
                <dt>收益</dt>
                <dd class="ok">{{ activeFateChoice.gain }}</dd>
              </div>
              <div>
                <dt>代价</dt>
                <dd class="err">{{ activeFateChoice.cost }}</dd>
              </div>
            </dl>
            <p class="note bp-detail-tip">重悟时候选会随本世行为权重重排。</p>
          </template>
        </template>
      </MasterDetailFrame>
    </div>

    <div v-else-if="activeTab === 'combos'" class="bp-stage" role="tabpanel" aria-label="连招谱">
      <MasterDetailFrame
        v-if="comboRows.length"
        aside-width="296px"
        max-height="264px"
        aria-label="连招图谱"
      >
        <template #list>
          <div class="bp-combo-tiles">
            <button
              v-for="row in comboRows"
              :key="String(row.id)"
              type="button"
              class="bp-combo-tile"
              :class="{ 'is-active': String(activeCombo?.id) === String(row.id) }"
              @click="selectedComboId = String(row.id)"
            >
              <PlanBArt
                :art-key="comboArtKey(String(row.id))"
                :label="String(row.name ?? row.id)"
                size="sm"
                class="bp-tile-art"
              />
              <span class="bp-combo-tile-copy">
                <b>{{ row.name }}</b>
                <small>{{ row.prev }} → {{ comboCurLabel(row) }}</small>
              </span>
            </button>
          </div>
        </template>
        <template #detail>
          <template v-if="activeCombo">
            <div class="bp-combo-showcase">
              <PlanBArt
                :art-key="comboArtKey(String(activeCombo.id))"
                :label="String(activeCombo.name ?? activeCombo.id)"
                class="bp-showcase-art"
              />
              <div class="bp-detail-head">
                <span class="wd-badge jade">连招式</span>
                <h3>{{ activeCombo.name }}</h3>
              </div>
            </div>
            <div class="bp-flow">
              <span>{{ activeCombo.prev }}</span>
              <i aria-hidden="true">→</i>
              <span>{{ comboCurLabel(activeCombo) }}</span>
            </div>
            <p class="bp-detail-text">{{ activeCombo.text }}</p>
            <span class="wd-badge ink bp-fit">触发：{{ comboCondition(activeCombo.cond) }}</span>
          </template>
        </template>
      </MasterDetailFrame>
      <EmptyState v-else copy-key="empty.lianzhao" title="连招未谱">
        <p>连招未谱，前后招未接。</p>
      </EmptyState>
    </div>

    <div v-else-if="activeTab === 'trib'" class="bp-stage" role="tabpanel" aria-label="天劫">
      <MasterDetailFrame aside-width="296px" max-height="248px" aria-label="天劫图鉴">
        <template #list>
          <div class="bp-tile-grid">
            <button
              v-for="row in tribRows"
              :key="String(row.id)"
              type="button"
              class="bp-tile"
              :class="{
                'is-active': String(activeTrib?.id) === String(row.id),
                'is-current': String(currentTrib?.id ?? '') === String(row.id),
              }"
              @click="selectedTribId = String(row.id)"
            >
              <span class="bp-tile-top">
                <b>{{ row.name }}</b>
                <i
                  v-if="tribCounters[String(row.id)]?.gap"
                  class="bp-gap-dot"
                  title="存在克劫缺口"
                ></i>
              </span>
              <small class="note">{{ row.test }}</small>
            </button>
          </div>
        </template>
        <template #detail>
          <template v-if="activeTrib">
            <div class="bp-detail-head">
              <span class="wd-badge ink">考较 · {{ activeTrib.test }}</span>
              <h3>{{ activeTrib.name }}</h3>
            </div>
            <p class="bp-detail-text">{{ activeTrib.desc }}</p>
            <p class="note bp-detail-tip">{{ tribCounters[String(activeTrib.id)]?.text }}</p>
            <span v-if="tribCounters[String(activeTrib.id)]?.gap" class="wd-badge cinnabar bp-fit">
              缺口：{{ tribCounters[String(activeTrib.id)]?.gap }}
            </span>
            <span v-else class="wd-badge jade bp-fit">应对完备</span>
          </template>
        </template>
      </MasterDetailFrame>
    </div>

    <div
      v-else-if="activeTab === 'fruit' && fruit"
      class="bp-stage"
      role="tabpanel"
      aria-label="百世道果"
    >
      <div class="bp-fate-active">
        <div class="bp-fate-head">
          <div>
            <span class="eyebrow">上世余韵</span>
            <h3>{{ fruit.label ?? '无名道果' }}</h3>
          </div>
          <span class="wd-badge gold tnum">上世分量 {{ fruit.score ?? 0 }}</span>
        </div>
        <dl class="bp-facts">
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
    </div>
  </section>
</template>

<style scoped>
.build-panel {
  position: relative;
  display: grid;
  gap: 10px;
  min-width: 0;
  padding: 11px 13px 13px;
}
.bp-corner {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 26px;
  height: 26px;
  opacity: 0.7;
  pointer-events: none;
}
.bp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  flex-wrap: wrap;
}
.bp-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
}
.bp-title-row h2 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 16px;
  font-weight: 600;
  color: var(--strong);
  letter-spacing: 1.5px;
}
.bp-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 0;
}
.bp-summary > div {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 3px 9px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  font-size: 11.5px;
}
.bp-summary dt {
  color: var(--muted);
}
.bp-summary dd {
  margin: 0;
  max-width: 112px;
  color: var(--strong);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bp-err {
  margin: 0;
}
.bp-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.bp-bar .note {
  font-size: 11.5px;
}
.bp-tile-grid,
.bp-combo-tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(146px, 1fr));
  gap: 6px;
}
.bp-combo-tiles {
  grid-template-columns: repeat(auto-fill, minmax(182px, 1fr));
}
.bp-tile,
.bp-combo-tile {
  display: grid;
  gap: 2px;
  min-width: 0;
  padding: 7px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--field-surface, var(--paper2));
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 140ms ease,
    background-color 140ms ease;
}
.bp-combo-tile {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
}
.bp-tile:hover,
.bp-combo-tile:hover {
  border-color: var(--edge);
}
.bp-tile.is-active,
.bp-combo-tile.is-active {
  border-color: var(--jade-deep, var(--jade));
  background: color-mix(in srgb, var(--jade) 10%, var(--panel-surface));
  box-shadow: var(--shadow-1);
}
.bp-tile.is-current {
  border-style: dashed;
  border-color: var(--cinnabar);
}
.bp-tile-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.bp-tile b,
.bp-combo-tile-copy b {
  font-size: 12.5px;
  color: var(--strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bp-tile small,
.bp-combo-tile-copy small {
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--muted);
}
.bp-tile small.ok {
  color: var(--jade-deep, var(--jade));
}
.bp-gap-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--cinnabar);
}
.bp-tile-art,
.bp-tile-art :deep(.plan-b-art) {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 6px;
  overflow: hidden;
}
.bp-combo-tile-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.bp-combo-showcase {
  display: flex;
  align-items: center;
  gap: 11px;
}
.bp-showcase-art,
.bp-showcase-art :deep(.plan-b-art) {
  width: 68px;
  height: 68px;
  flex: none;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 52%, var(--edge));
}
.bp-detail-head {
  display: grid;
  justify-items: start;
  gap: 4px;
}
.bp-detail-head h3,
.bp-fate-head h3 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 17px;
  font-weight: 600;
  color: var(--strong);
  letter-spacing: 1px;
}
.bp-detail-dl {
  display: grid;
  gap: 7px;
  margin: 0;
}
.bp-detail-dl dt {
  font-size: 11px;
  color: var(--muted);
}
.bp-detail-dl dd {
  margin: 2px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
}
.bp-detail-text {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.58;
  color: var(--ink);
}
.bp-detail-tip {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
}
.bp-flow {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  font-weight: 600;
}
.bp-flow span {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--edge);
  background: var(--paper2);
  color: var(--strong);
}
.bp-flow i {
  font-style: normal;
  color: var(--gold-dim, var(--gold));
}
.bp-fit {
  width: fit-content;
}
.bp-fate-active {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--gold) 36%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 70%, var(--panel-surface));
}
.bp-fate-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.bp-facts {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 6px 12px;
  margin: 0;
  font-size: 13px;
}
.bp-facts dt {
  color: var(--muted);
}
.bp-facts dd {
  margin: 0;
}
.bp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
@media (prefers-reduced-motion: reduce) {
  .bp-tile,
  .bp-combo-tile {
    transition: none;
  }
}
</style>
