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

const game = useGame();
const expanded = ref<Record<string, boolean>>({});
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const info = computed(() => ruinInfo(legacy.value));
const current = computed(() => info.value.current);
const nodeType = computed(() => current.value?.seq[current.value.index] ?? '');
const choices = computed(() =>
  current.value?.site ? ruinChoices(legacy.value, current.value.site, nodeType.value) : [],
);
/** 遗迹场景横幅（RUIN_SITES.id → front_ruin_*）；缺图回 null，由模板回退墨线图标。 */
const siteScene = computed<SceneAssetKey | null>(() => ruinSceneKey(current.value?.site?.id));
/** 守关者立绘只在 guard 节点出现（front_ruin_guard_*）。 */
const guardScene = computed<SceneAssetKey | null>(() =>
  nodeType.value === 'guard' ? ruinGuardSceneKey(current.value?.site?.id) : null,
);
const knownSites = computed(() => info.value.sites.filter((item) => item.known));
const regions = computed(() => {
  const value = CONTENT.REGIONS;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
});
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
  <section class="ruin-panel" aria-label="上古遗迹面板">
    <header class="ru-anchor panel">
      <span class="ru-anchor-mark" aria-hidden="true">
        <InkIcon name="trial" :size="26" />
      </span>
      <div>
        <h2>上古遗迹</h2>
        <p class="note">每处五至七个节点，每步占一旬。入口可退，深入后退出也要算上回头路。</p>
      </div>
    </header>
    <SceneImage asset-key="front_ui_ruins" alt="上古遗迹" class="ru-banner" eager />
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <template v-if="current?.site">
      <section class="ru-card wd-section">
        <header class="ru-head wd-section-head">
          <div class="wd-section-heading">
            <h3>{{ current.site.name }}</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge jade"
              >第 {{ current.index + 1 }} / {{ current.seq.length }} 节点</span
            >
          </div>
        </header>
        <div class="wd-section-body">
          <SceneImage
            v-if="siteScene"
            class="ru-scene"
            :asset-key="siteScene"
            :alt="current.site.name"
            eager
          />
          <SceneImage v-if="guardScene" class="ru-guard-art" :asset-key="guardScene" alt="守关者" />
          <p class="ru-region note">
            <span class="wd-badge ink">
              {{
                regions.find((row) => row.id === current?.site?.region)?.name ??
                current?.site?.region
              }}
            </span>
            · 气血 {{ Math.round(Number(legacy.hp ?? 0)) }}/{{
              Math.round(Number(legacy.hpMax ?? 0))
            }}
          </p>
          <p class="ru-text">{{ ruinNodeText(current.site, nodeType) }}</p>
          <div v-if="nodeType === 'relic'" class="ru-actions wd-actionbar-actions">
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
          </div>
          <div v-else class="ru-actions wd-actionbar-actions">
            <button
              v-for="choice in choices"
              :key="choice.key"
              type="button"
              class="btn ghost"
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
          <button
            type="button"
            class="btn danger"
            :disabled="!can('do_ruinleave')"
            @click="run('do_ruinleave')"
          >
            {{ current.index === 0 ? '入口退出 · 不耗时' : '退出遗迹 · 再耗一旬' }}
          </button>
        </div>
      </section>
    </template>
    <template v-else>
      <div class="ru-actions ru-search-actions wd-actionbar-actions">
        <button
          type="button"
          class="btn"
          :disabled="!can('do_ruinsearch')"
          @click="run('do_ruinsearch')"
        >
          循残图访古 · 一旬
        </button>
      </div>
      <section class="ru-site-section wd-section" aria-labelledby="ru-sites-title">
        <header class="ru-head wd-section-head">
          <div class="wd-section-heading">
            <h3 id="ru-sites-title">遗迹图录</h3>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ knownSites.length }} 处</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="knownSites.length" id="ru-sites-grid" class="ru-site-grid wd-itemgrid">
            <article
              v-for="site in visibleItems(knownSites, 'ruin-sites')"
              :key="site.id"
              class="ru-card wd-item"
            >
              <div class="wd-item-art" aria-hidden="true">
                <SceneImage
                  v-if="ruinSceneKey(site.id)"
                  class="ru-thumb"
                  :asset-key="ruinSceneKey(site.id)!"
                  :alt="site.name"
                />
                <InkIcon v-else name="trial" :size="24" />
              </div>
              <div class="wd-item-copy">
                <div class="ru-head wd-item-heading">
                  <h3 class="wd-item-name">{{ site.name }}</h3>
                  <span class="wd-badge" :class="site.cleared ? 'gold' : 'ink'">
                    {{ site.cleared ? '已探尽' : '在册' }}
                  </span>
                </div>
                <p class="note">
                  {{ regions.find((row) => row.id === site.region)?.name ?? site.region }} · 境界
                  {{ site.minRealm }}
                </p>
                <button
                  type="button"
                  class="btn ghost"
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
          <EmptyState
            v-if="!knownSites.length"
            copy-key="empty.yiji"
            title="尚未收录"
            art="ui_empty_ruin"
          >
            <p>此处尚无线索，先循迹寻来。</p>
          </EmptyState>
        </div>
      </section>
    </template>
    <section class="ru-card wd-section" aria-labelledby="ru-relics-title">
      <header class="ru-head wd-section-head">
        <div class="wd-section-heading">
          <h3 id="ru-relics-title">遗物</h3>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge gold">
            {{ info.relics.filter((item) => item.owned).length }} / {{ info.relics.length }}
          </span>
        </div>
      </header>
      <div class="wd-section-body">
        <div v-if="info.relics.length" id="ru-relics-grid" class="ru-relic-grid wd-itemgrid">
          <article
            v-for="item in visibleItems(info.relics, 'ruin-relics')"
            :key="item.id"
            class="ru-relic wd-item"
          >
            <div class="wd-item-art" aria-hidden="true">
              <InkIcon name="bag" :size="24" />
            </div>
            <div class="wd-item-copy">
              <div class="ru-relic-head">
                <b class="wd-item-name">{{ item.name }}</b>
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
      </div>
    </section>
  </section>
</template>

<style scoped>
.ruin-panel {
  min-width: 0;
}
.ru-anchor {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
}
.ru-anchor-mark {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.ru-anchor h2,
.ru-card h3 {
  margin: 0;
}
.ru-anchor p,
.ru-card p {
  margin: 4px 0 0;
}
.ru-card,
.ru-site-section {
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
.ru-text {
  margin-top: 8px;
}
.ru-actions {
  display: grid;
  gap: 8px;
  margin: 12px 0;
}
.ru-search-actions {
  margin-top: 16px;
}
.ru-actions small {
  display: block;
  margin-top: 3px;
}
.ru-site-grid,
.ru-relic-grid {
  gap: 10px;
}
.ru-card.wd-item,
.ru-relic {
  min-width: 0;
  padding: 12px;
}
.ru-site-grid .ru-card {
  margin-top: 0;
}
.wd-item-art {
  display: grid;
  place-items: center;
  flex: 0 0 44px;
  width: 44px;
  height: 44px;
}
.ru-scene {
  margin-bottom: 12px;
}
.ru-banner {
  margin-top: 12px;
}
.ru-guard-art {
  width: min(220px, 60%);
  margin: 0 auto 12px;
}
.ru-thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
}
.ru-thumb :deep(.scene-image__fallback) {
  display: none;
}
.wd-item-copy {
  display: grid;
  min-width: 0;
  gap: 6px;
}
.wd-item-heading,
.ru-relic-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.wd-item-name {
  overflow-wrap: anywhere;
}
.ru-empty {
  margin-top: 12px;
}
.ru-empty p {
  margin-bottom: 0;
}
.ru-disclosure {
  display: flex;
  justify-content: center;
  margin-top: 10px;
}
.ru-disclosure-button {
  width: auto;
  min-width: 96px;
}
@media (max-width: 680px) {
  .ru-site-grid,
  .ru-relic-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .wd-section-body {
    padding: 12px;
  }
}
@media (max-width: 560px) {
  .ru-anchor {
    align-items: flex-start;
    padding: 12px;
  }
}
@media (pointer: coarse) {
  .ru-actions button,
  .ru-disclosure-button {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ruin-panel,
  .ruin-panel .panel,
  .ruin-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
