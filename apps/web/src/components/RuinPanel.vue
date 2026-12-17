<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  RELICS,
  ruinChoices,
  ruinInfo,
  ruinNodeText,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';
import { ruinGuardSceneKey, ruinSceneKey, type SceneAssetKey } from '../scene-assets';
import InkIcon from './InkIcon.vue';
import SceneImage from './SceneImage.vue';
import EmptyState from './ui/EmptyState.vue';
import SegmentedTabs, { type SegmentedTabItem } from './ui/SegmentedTabs.vue';

const game = useGame();
const panelTab = ref<'sites' | 'relics'>('sites');
const expanded = ref<Record<string, boolean>>({});
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const info = computed(() => ruinInfo(legacy.value));
const current = computed(() => info.value.current);
const nodeType = computed(() => current.value?.seq[current.value.index] ?? '');
const choices = computed(() =>
  current.value?.site ? ruinChoices(legacy.value, current.value.site, nodeType.value) : [],
);
/** 遗迹场景横幅（RUIN_SITES.id → front_ruin_*）；缺图回 null，由舞台回退总览图。 */
const siteScene = computed<SceneAssetKey | null>(() => ruinSceneKey(current.value?.site?.id));
const stageScene = computed<SceneAssetKey>(() =>
  current.value?.site && siteScene.value ? siteScene.value : 'front_ui_ruins',
);
/** 守关者立绘只在 guard 节点出现（front_ruin_guard_*）。 */
const guardScene = computed<SceneAssetKey | null>(() =>
  nodeType.value === 'guard' ? ruinGuardSceneKey(current.value?.site?.id) : null,
);
const knownSites = computed(() => info.value.sites.filter((item) => item.known));
const ownedRelicCount = computed(() => info.value.relics.filter((item) => item.owned).length);
const ruinTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'sites', label: '遗迹图录', badge: knownSites.value.length, tone: 'jade' },
  {
    id: 'relics',
    label: '遗物',
    badge: `${ownedRelicCount.value}/${info.value.relics.length}`,
    tone: 'gold',
  },
]);
const regions = computed(() => {
  const value = CONTENT.REGIONS;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
});
const regionLabel = (id: unknown): string => {
  const key = String(id ?? '');
  return String(regions.value.find((row) => row.id === key)?.name ?? key);
};
const contentRow = (key: string, id: string): Record<string, unknown> => {
  const value = CONTENT[key];
  return Array.isArray(value)
    ? ((value.find(
        (row) => row && typeof row === 'object' && (row as Record<string, unknown>).id === id,
      ) as Record<string, unknown> | undefined) ?? {})
    : {};
};
function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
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
</script>

<template>
  <section class="ruin-panel play-split" aria-label="上古遗迹面板">
    <aside class="play-split-stage ru-stage">
      <SceneImage
        :asset-key="stageScene"
        :alt="current?.site?.name ?? '上古遗迹'"
        class="play-stage-bg ru-stage-bg"
        eager
      />
      <div class="play-stage-scrim ru-stage-scrim" aria-hidden="true"></div>
      <div class="play-stage-top ru-stage-top">
        <span class="play-frosted ru-stage-pill">
          {{
            current?.site
              ? `${regionLabel(current.site.region)} · 第 ${current.index + 1}/${current.seq.length} 节点`
              : '历练 · 上古遗迹'
          }}
        </span>
        <span v-if="!current?.site" class="play-frosted ru-stage-pill tnum">
          {{ knownSites.length }} 处 · 遗物 {{ ownedRelicCount }}/{{ info.relics.length }}
        </span>
      </div>
      <div class="play-stage-bottom ru-stage-foot">
        <h2>{{ current?.site ? current.site.name : '上古遗迹' }}</h2>
        <p v-if="current?.site" class="tnum">
          气血 {{ Math.round(Number(legacy.hp ?? 0)) }} /
          {{ Math.round(Number(legacy.hpMax ?? 0)) }} · 深入后退出需再耗一旬。
        </p>
        <p v-else>每处五至七个节点，每步占一旬。入口可退，深入后退出也要算上回头路。</p>
        <button
          v-if="!current?.site"
          type="button"
          class="btn ru-search-btn"
          :disabled="!can('do_ruinsearch')"
          @click="run('do_ruinsearch')"
        >
          循残图访古 · 一旬
        </button>
      </div>
    </aside>

    <div class="play-split-pane">
      <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

      <template v-if="current?.site">
        <section class="play-card ru-run-card">
          <div class="play-kicker">
            <h3>{{ current.site.name }}</h3>
            <span class="wd-badge jade tnum">
              第 {{ current.index + 1 }} / {{ current.seq.length }} 节点
            </span>
          </div>
          <div class="ru-track" aria-label="遗迹节点进度">
            <i
              v-for="(step, idx) in current.seq"
              :key="`${step}-${idx}`"
              :class="{ done: idx < current.index, active: idx === current.index }"
            ></i>
          </div>
          <SceneImage v-if="guardScene" class="ru-guard-art" :asset-key="guardScene" alt="守关者" />
          <p class="ru-region note tnum">
            <span class="wd-badge ink">{{ regionLabel(current.site.region) }}</span>
            · 气血 {{ Math.round(Number(legacy.hp ?? 0)) }}/{{
              Math.round(Number(legacy.hpMax ?? 0))
            }}
          </p>
          <p class="ru-text">{{ ruinNodeText(current.site, nodeType) }}</p>
          <div v-if="nodeType === 'relic'" class="ru-actions">
            <button
              type="button"
              class="btn"
              :disabled="!can('do_ruintake')"
              @click="run('do_ruintake', ['relic'])"
            >
              取遗物 · {{ RELICS.find((item) => item.id === current?.site?.relic)?.name }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="!can('do_ruintake')"
              @click="run('do_ruintake', ['gongfa'])"
            >
              取功法 ·
              {{ contentRow('GONGFA', String(current.site.gongfa)).name ?? current.site.gongfa }}
            </button>
            <button
              type="button"
              class="btn ghost"
              :disabled="!can('do_ruintake')"
              @click="run('do_ruintake', ['clue'])"
            >
              取道书或线索 ·
              {{ contentRow('DAOSHU', String(current.site.book)).name ?? current.site.book }}
            </button>
            <button
              v-if="current.site.id === 'jianzhong'"
              type="button"
              class="btn ghost"
              :disabled="!can('do_ruintake')"
              @click="run('do_ruintake', ['return_sword'])"
            >
              回剑归冢 · 剑意共鸣
            </button>
          </div>
          <div v-else class="ru-actions">
            <button
              v-for="choice in choices"
              :key="choice.key"
              type="button"
              class="btn ghost ru-choice-btn"
              :disabled="
                !can(choice.key === 'step' ? 'do_ruinstep' : 'do_ruinopt') || !!choice.disabled
              "
              @click="
                choice.key === 'step'
                  ? run('do_ruinstep')
                  : run('do_ruinopt', [nodeType, choice.key])
              "
            >
              {{ choice.label }}<small class="note">{{ choice.disabled ?? choice.note }}</small>
            </button>
          </div>
          <div class="ru-run-footer">
            <button
              type="button"
              class="btn danger sm ru-leave-btn"
              :disabled="!can('do_ruinleave')"
              @click="run('do_ruinleave')"
            >
              {{ current.index === 0 ? '入口退出 · 不耗时' : '退出遗迹 · 再耗一旬' }}
            </button>
          </div>
        </section>
      </template>

      <template v-else>
        <SegmentedTabs
          :model-value="panelTab"
          :items="ruinTabs"
          aria-label="遗迹分类"
          @update:model-value="(id) => (panelTab = id as 'sites' | 'relics')"
        />

        <section v-if="panelTab === 'sites'" class="play-card ru-list-card" aria-label="遗迹图录">
          <div class="play-kicker">
            <h3>遗迹图录</h3>
            <span class="wd-badge ink tnum">{{ knownSites.length }} 处</span>
          </div>
          <div v-if="knownSites.length" id="ru-sites-grid" class="ru-site-grid">
            <article
              v-for="site in visibleItems(knownSites, 'ruin-sites')"
              :key="site.id"
              class="ru-item"
            >
              <div class="ru-item-art" aria-hidden="true">
                <SceneImage
                  v-if="ruinSceneKey(site.id)"
                  class="ru-thumb"
                  :asset-key="ruinSceneKey(site.id)!"
                  :alt="site.name"
                />
                <InkIcon v-else name="trial" :size="22" />
              </div>
              <div class="ru-item-copy">
                <div class="ru-item-heading">
                  <b>{{ site.name }}</b>
                  <span class="wd-badge" :class="site.cleared ? 'gold' : 'ink'">
                    {{ site.cleared ? '已探尽' : '在册' }}
                  </span>
                </div>
                <p class="note">{{ regionLabel(site.region) }} · 境界 {{ site.minRealm }}</p>
                <button
                  type="button"
                  class="btn ghost sm ru-enter-btn"
                  :disabled="
                    !can('do_ruingo') ||
                    site.cleared ||
                    legacy.place !== site.region ||
                    Number(legacy.xRealm ?? 0) < site.minRealm
                  "
                  @click="run('do_ruingo', [site.id])"
                >
                  进入遗址
                </button>
              </div>
            </article>
          </div>
          <EmptyState v-else copy-key="empty.yiji" title="尚未收录" art="ui_empty_ruin">
            <p>此处尚无线索，先循迹寻来。</p>
          </EmptyState>
          <div v-if="knownSites.length > 8" class="ru-disclosure">
            <button
              class="ru-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('ruin-sites')"
              aria-controls="ru-sites-grid"
              @click="toggleExpanded('ruin-sites')"
            >
              {{ isExpanded('ruin-sites') ? '收起' : '展开全部' }}
            </button>
          </div>
        </section>
      </template>

      <section
        v-if="current?.site || panelTab === 'relics'"
        class="play-card ru-list-card"
        aria-label="遗物"
      >
        <div class="play-kicker">
          <h3>遗物</h3>
          <span class="wd-badge gold tnum">{{ ownedRelicCount }} / {{ info.relics.length }}</span>
        </div>
        <div v-if="info.relics.length" id="ru-relics-grid" class="ru-relic-grid">
          <article
            v-for="item in visibleItems(info.relics, 'ruin-relics')"
            :key="item.id"
            class="ru-item"
          >
            <div class="ru-item-art" aria-hidden="true">
              <InkIcon name="bag" :size="20" />
            </div>
            <div class="ru-item-copy">
              <div class="ru-item-heading">
                <b>{{ item.name }}</b>
                <span v-if="item.owned" class="wd-badge jade">已得</span>
              </div>
              <p class="note">{{ item.eff }}</p>
            </div>
          </article>
        </div>
        <div v-if="info.relics.length > 8" class="ru-disclosure">
          <button
            class="ru-disclosure-button btn ghost sm"
            type="button"
            :aria-expanded="isExpanded('ruin-relics')"
            aria-controls="ru-relics-grid"
            @click="toggleExpanded('ruin-relics')"
          >
            {{ isExpanded('ruin-relics') ? '收起' : '展开全部' }}
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.ruin-panel {
  min-width: 0;
}
.ru-stage {
  min-height: 224px;
}
.ru-stage-bg {
  border: 0;
  border-radius: 0;
}
.ru-stage-scrim {
  background: linear-gradient(
    180deg,
    rgba(16, 20, 18, 0.42) 0%,
    rgba(16, 20, 18, 0.08) 38%,
    rgba(16, 20, 18, 0.24) 58%,
    rgba(16, 20, 18, 0.84) 100%
  );
}
.ru-stage-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ru-stage-pill {
  padding: 3px 10px;
  font-weight: 500;
}
.ru-stage-foot {
  display: grid;
  gap: 6px;
  padding: 14px;
  color: #fff6e6;
}
.ru-stage-foot h2 {
  margin: 0;
  color: #fff6e6;
  font-family: var(--font-title);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: 3px;
}
.ru-stage-foot p {
  margin: 0;
  color: rgba(255, 246, 230, 0.84);
  font-size: 12px;
  line-height: 1.55;
}
.ru-search-btn {
  width: 100%;
  min-height: 36px;
  margin-top: 4px;
  border-radius: 999px;
}

.ru-run-card,
.ru-list-card {
  display: grid;
  gap: 10px;
}
.ru-track {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16px, 1fr));
  gap: 4px;
}
.ru-track i {
  height: 4px;
  border-radius: 999px;
  background: var(--paper2);
}
.ru-track i.done {
  background: var(--jade);
}
.ru-track i.active {
  background: var(--gold);
}
.ru-guard-art {
  width: min(196px, 64%);
  margin: 0 auto;
}
.ru-region {
  margin: 0;
  font-size: 12px;
}
.ru-text {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.75;
}
.ru-actions {
  display: grid;
  gap: 7px;
}
.ru-choice-btn {
  text-align: left;
}
.ru-actions small {
  display: block;
  margin-top: 2px;
}
.ru-run-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: 6px;
  border-top: 1px dashed var(--edge-faint);
}
.ru-leave-btn,
.ru-enter-btn {
  border-radius: 999px;
}
.ru-enter-btn {
  justify-self: start;
}
.ru-site-grid,
.ru-relic-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 8px;
  max-height: clamp(240px, 48vh, 420px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.ru-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.ru-item-art {
  display: grid;
  place-items: center;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  border-radius: 6px;
  background: var(--panel-surface);
}
.ru-thumb {
  width: 40px;
  height: 40px;
  border-radius: 6px;
}
.ru-thumb :deep(.scene-image__fallback) {
  display: none;
}
.ru-item-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 4px;
}
.ru-item-copy p {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.45;
}
.ru-item-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.ru-item-heading b {
  color: var(--strong);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.ru-disclosure {
  display: flex;
  justify-content: center;
}
.ru-disclosure-button {
  min-width: 96px;
  border-radius: 999px;
}
@media (pointer: coarse) {
  .ru-actions button,
  .ru-disclosure-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ruin-panel,
  .ruin-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
