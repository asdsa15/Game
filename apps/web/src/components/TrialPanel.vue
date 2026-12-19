<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  getTrialInfo,
  getTrialMilestones,
  toLegacyView,
  WORLD_ACTIONS,
  type TrialMilestoneView,
  type TrialView,
} from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from './SceneImage.vue';
import { regionSceneKey, sceneKey, type SceneAssetKey } from '../scene-assets';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const trials = computed<TrialView[]>(() => (game.state ? getTrialInfo(game.state, CONTENT) : []));
const currentPlace = computed(() => String(legacy.value.place ?? ''));

const REGIONS = [
  { id: 'qingyue', name: '东洲·青岳' },
  { id: 'nanyue', name: '南疆·赤炎' },
  { id: 'xisha', name: '西漠·流沙' },
  { id: 'beiyuan', name: '北原·寒渊' },
  { id: 'zhongzhou', name: '中州·天阙' },
];

const activeRegion = ref<string>(REGIONS.find((r) => r.id === currentPlace.value)?.id ?? 'qingyue');
const regionTrials = computed(() =>
  trials.value.filter((t) => t.region === activeRegion.value).sort((a, b) => a.order - b.order),
);
const regionBanner = computed<SceneAssetKey | null>(() => regionSceneKey(activeRegion.value));

// 节点地图：已通关点亮 / 当前（未通关但前置满足）高亮 / 未解锁灰
function nodeState(trial: TrialView): 'cleared' | 'current' | 'locked' {
  if (trial.cleared) return 'cleared';
  return trial.locked ? 'locked' : 'current';
}
const clearedCount = computed(() => regionTrials.value.filter((t) => t.cleared).length);
const starSum = computed(() => regionTrials.value.reduce((sum, t) => sum + t.starRating, 0));
const starMax = computed(() => regionTrials.value.reduce((sum, t) => sum + t.star, 0));
const milestones = computed<TrialMilestoneView[]>(() =>
  game.state ? getTrialMilestones(game.state, CONTENT) : [],
);
const totalStars = computed(() => trials.value.reduce((sum, trial) => sum + trial.starRating, 0));
const claimableMilestonesCount = computed(
  () => milestones.value.filter((m) => m.claimable && !m.claimed).length,
);
const milestonesOpen = ref(false);

const selected = ref<TrialView | null>(null);
function select(trial: TrialView): void {
  selected.value = selected.value?.id === trial.id ? null : trial;
}
function placeArt(trial: TrialView): SceneAssetKey | null {
  return sceneKey(`front_place_${trial.place}`);
}
function trialArt(trial: TrialView): SceneAssetKey | null {
  return trial.bossArt ? sceneKey(trial.bossArt) : placeArt(trial);
}
const inRegion = (trial: TrialView) => trial.region === activeRegion.value;
const locationRows = computed<ReadonlyArray<Record<string, unknown>>>(
  () =>
    (Array.isArray(CONTENT.LOCATIONS) ? CONTENT.LOCATIONS : []) as ReadonlyArray<
      Record<string, unknown>
    >,
);
const selectedPlaceName = computed(() => {
  const trial = selected.value;
  if (!trial) return '';
  return String(locationRows.value.find((l) => l.id === trial.place)?.name ?? trial.place);
});
const selectedRegionName = computed(
  () => REGIONS.find((r) => r.id === selected.value?.region)?.name ?? '',
);
const selectedInRegion = computed(() => !!selected.value && inRegion(selected.value));

function enter(trial: TrialView): void {
  if (game.phase !== 'play') return;
  const name = trial.cleared ? 'do_trialfight' : 'do_trialenter';
  if (!(WORLD_ACTIONS as readonly string[]).includes(name)) return;
  game.dispatch('world-action', { name, args: [trial.id] });
  selected.value = null;
}
function claim(milestone: TrialMilestoneView): void {
  if (game.phase !== 'play') return;
  if (!(WORLD_ACTIONS as readonly string[]).includes('do_trialclaim')) return;
  game.dispatch('world-action', { name: 'do_trialclaim', args: [milestone.id] });
}
</script>

<template>
  <section class="trial-panel" aria-label="历练关卡">
    <header class="tp-head">
      <div class="tp-head-title">
        <h2>历练</h2>
        <span class="tp-head-sub">破关得常驻加成，可重复挑战刷星</span>
      </div>
      <div class="tp-summary">
        <span>
          已通关 <b>{{ clearedCount }}/{{ regionTrials.length }}</b>
        </span>
        <span>
          ★<b>{{ starSum }}/{{ starMax }}</b>
        </span>
        <span class="tp-total-stars" data-testid="trial-total-stars">
          诸州合计 ★<b>{{ totalStars }}</b>
        </span>
      </div>
    </header>

    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <nav class="tp-regions wd-chips" aria-label="选择州">
      <button
        v-for="region in REGIONS"
        :key="region.id"
        type="button"
        class="wd-chip"
        :class="{ on: activeRegion === region.id }"
        :aria-pressed="activeRegion === region.id"
        @click="activeRegion = region.id"
      >
        {{ region.name }}
      </button>
    </nav>

    <div class="tp-path-stage">
      <SceneImage
        v-if="regionBanner"
        :asset-key="regionBanner"
        :alt="`${REGIONS.find((r) => r.id === activeRegion)?.name}州境`"
        class="tp-region-art"
        eager
      />
      <div class="tp-stage-veil" aria-hidden="true" />
      <div class="tp-node-map" role="list">
        <button
          v-for="(trial, index) in regionTrials"
          :key="trial.id"
          type="button"
          class="tp-node"
          :class="[nodeState(trial), { open: selected?.id === trial.id }]"
          :data-testid="`trial-node-${trial.id}`"
          :disabled="trial.locked"
          role="listitem"
          :aria-label="`${trial.name}${trial.cleared ? '（已通关）' : trial.locked ? '（未解锁）' : ''}`"
          @click="select(trial)"
        >
          <span class="tp-node-seal">
            <SceneImage
              v-if="trialArt(trial) && !trial.locked"
              :asset-key="trialArt(trial)!"
              :alt="trial.bossName || trial.name"
              class="tp-node-art"
            />
            <span v-else class="tp-node-index">{{ trial.locked ? '🔒' : index + 1 }}</span>
            <span v-if="trial.cleared" class="tp-node-check" aria-hidden="true">✓</span>
          </span>
          <span class="tp-node-name">{{ trial.locked ? '？？？' : trial.name }}</span>
          <span class="tp-node-star" aria-hidden="true">{{
            trial.cleared ? '★'.repeat(trial.starRating) : trial.locked ? '未解锁' : '可挑战'
          }}</span>
        </button>
      </div>
    </div>

    <Transition name="tp-modal">
      <div
        v-if="selected"
        class="tp-detail-backdrop"
        role="presentation"
        @click.self="selected = null"
      >
        <article class="tp-detail panel" :data-testid="`trial-detail-${selected.id}`">
          <header class="tp-detail-head">
            <div>
              <h3>{{ selected.name }}</h3>
              <p class="note">{{ selected.desc }}</p>
            </div>
            <button type="button" class="btn ghost sm" @click="selected = null">关闭</button>
          </header>
          <div class="tp-detail-body">
            <SceneImage
              v-if="trialArt(selected)"
              :asset-key="trialArt(selected)!"
              :alt="selected.bossName || selected.name"
              class="tp-detail-art"
            />
            <div class="tp-detail-info">
              <dl class="tp-facts-grid">
                <div>
                  <dt>地点</dt>
                  <dd>{{ selectedPlaceName }}</dd>
                </div>
                <div>
                  <dt>步数</dt>
                  <dd>{{ selected.steps }}</dd>
                </div>
                <div>
                  <dt>首领</dt>
                  <dd>{{ selected.bossName || '—' }}</dd>
                </div>
                <div>
                  <dt>通关</dt>
                  <dd>{{ selected.clearCount ? `${selected.clearCount} 次` : '未破关' }}</dd>
                </div>
              </dl>
              <div class="tp-star-box">
                <span class="tp-star-title">
                  星级任务 · {{ '★'.repeat(selected.starRating) || '未通关' }}
                </span>
                <div class="tp-star-conds">
                  <span v-for="cond in selected.starConds" :key="cond.stars">
                    {{ '★'.repeat(cond.stars) }} {{ cond.text }}
                  </span>
                  <small>{{ selected.nextStarHint }}</small>
                </div>
              </div>
            </div>
          </div>
          <p v-if="selected.locked" class="note tp-lock">{{ selected.lockText }}</p>
          <p v-else-if="!selectedInRegion" class="note tp-lock">须前往{{ selectedRegionName }}</p>
          <div class="tp-actions">
            <button
              type="button"
              class="btn tp-enter-btn"
              data-testid="trial-enter"
              :disabled="game.phase !== 'play' || !inRegion(selected) || selected.locked"
              @click="enter(selected)"
            >
              {{ selected.cleared ? '再次挑战' : '前往破关' }}
            </button>
          </div>
        </article>
      </div>
    </Transition>

    <section v-if="milestones.length" class="tp-milestones" aria-label="历练累计星数奖励">
      <header class="tp-milestone-bar">
        <div class="tp-milestone-bar-info">
          <h3>累计历练所得</h3>
          <span class="tp-milestone-total">诸州合计 {{ totalStars }}★</span>
          <span v-if="claimableMilestonesCount > 0" class="tp-milestone-badge">
            可领 {{ claimableMilestonesCount }} 项
          </span>
        </div>
        <button
          type="button"
          class="btn ghost sm"
          data-testid="trial-milestone-toggle"
          :aria-expanded="milestonesOpen"
          @click="milestonesOpen = !milestonesOpen"
        >
          {{ milestonesOpen ? '收起' : '展开领奖' }}
        </button>
      </header>
      <div v-show="milestonesOpen" class="tp-milestone-row">
        <article
          v-for="milestone in milestones"
          :key="milestone.id"
          class="tp-milestone"
          :class="{ claimed: milestone.claimed, claimable: milestone.claimable }"
          :data-testid="`trial-milestone-${milestone.id}`"
          :data-claimed="milestone.claimed"
        >
          <b>{{ milestone.stars }}★ · {{ milestone.name }}</b>
          <span class="tp-milestone-reward">{{ milestone.rewardText }}</span>
          <small>{{ milestone.desc }}</small>
          <button
            v-if="!milestone.claimed"
            type="button"
            class="btn sm"
            :data-testid="`trial-milestone-claim-${milestone.id}`"
            :disabled="game.phase !== 'play' || !milestone.claimable"
            @click="claim(milestone)"
          >
            {{ milestone.claimable ? '领取' : `尚缺 ${milestone.stars - totalStars}★` }}
          </button>
          <span v-else class="tp-milestone-done">已领取</span>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.trial-panel {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.tp-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-variant-numeric: tabular-nums;
}
.tp-summary span {
  padding: 4px 10px;
  border: 1px solid var(--edge);
  border-radius: 999px;
  background: var(--panel-surface);
  color: var(--muted);
  font-size: 12px;
}
.tp-summary b {
  color: var(--gold);
}
.tp-total-stars {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--gold) 42%, var(--edge-faint));
  border-radius: 999px;
  background: color-mix(in srgb, var(--gold) 8%, var(--paper2));
}
.tp-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px 16px;
}
.tp-head-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 12px;
}
.tp-head h2 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: 4px;
}
.tp-head-sub {
  font-size: 12px;
  color: var(--muted);
}
.tp-regions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
/* 历练山水路径舞台 */
.tp-path-stage {
  position: relative;
  display: grid;
  align-items: center;
  min-height: 252px;
  overflow: hidden;
  padding: 18px 16px;
  border: 1px solid color-mix(in srgb, var(--gold) 26%, var(--edge));
  border-radius: var(--radius-card);
  background: var(--paper2);
  box-shadow: var(--shadow-1);
}
.tp-region-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: inherit;
  opacity: 0.62;
}
.tp-region-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.tp-stage-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--paper) 54%, transparent),
    color-mix(in srgb, var(--paper) 28%, transparent) 50%,
    color-mix(in srgb, var(--paper) 66%, transparent)
  );
}
.tp-node-map {
  position: relative;
  z-index: 1;
  display: grid;
  /* B4：单功能节点按钮上限 240px，宽屏不把列拉到 255px。 */
  grid-template-columns: repeat(auto-fit, minmax(112px, 240px));
  justify-content: center;
  align-items: start;
  gap: 14px 18px;
}
.tp-node {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 6px;
  border: 0;
  border-radius: var(--radius-soft);
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: center;
  cursor: pointer;
  transition: transform 150ms ease;
}
.tp-node:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 36px;
  right: -18px;
  width: 18px;
  border-top: 2px dashed color-mix(in srgb, var(--jade) 45%, transparent);
  pointer-events: none;
}
.tp-node:hover:not(:disabled) {
  transform: translateY(-2px);
}
.tp-node:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.tp-node-seal {
  position: relative;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  border: 2px solid var(--edge);
  background: var(--panel-surface);
  overflow: visible;
  transition:
    border-color 150ms ease,
    box-shadow 150ms ease;
}
.tp-node.cleared .tp-node-seal {
  border-color: var(--jade);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--jade) 14%, transparent);
}
.tp-node.current .tp-node-seal {
  border-color: var(--gold);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--gold) 24%, transparent);
}
.tp-node.open .tp-node-seal {
  border-color: var(--gold-bright, var(--gold));
}
.tp-node-art {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  overflow: hidden;
}
.tp-node-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.tp-node-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.tp-node-art :deep(.scene-image::after) {
  display: none;
}
.tp-node-index {
  color: var(--muted);
  font-size: 14px;
}
.tp-node-check {
  position: absolute;
  right: -4px;
  bottom: -4px;
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--jade-deep);
  color: var(--paper);
  font-size: 11px;
  font-weight: 700;
}
.tp-node-name {
  overflow-wrap: anywhere;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 13.5px;
  letter-spacing: 1px;
}
.tp-node-star {
  font-size: 11px;
  color: var(--gold);
}
/* 居中浮层详情卡 */
.tp-detail-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: color-mix(in srgb, var(--ink) 45%, transparent);
  backdrop-filter: blur(4px);
}
.tp-detail {
  width: 100%;
  max-width: 560px;
  max-height: 86dvh;
  overflow-y: auto;
  padding: 16px;
  box-shadow: 0 18px 48px color-mix(in srgb, var(--ink) 26%, transparent);
}
.tp-detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}
.tp-detail-head h3 {
  margin: 0 0 4px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 22px;
  letter-spacing: 3px;
}
.tp-detail-head p {
  margin: 0;
}
.tp-detail-body {
  display: grid;
  grid-template-columns: 150px minmax(0, 1fr);
  gap: 14px;
  margin-top: 12px;
}
.tp-detail-art {
  height: 160px;
}
.tp-detail-info {
  display: grid;
  gap: 10px;
  align-content: start;
}
.tp-facts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 10px;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.tp-facts-grid > div {
  padding: 5px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.tp-facts-grid dt {
  font-size: 11px;
  color: var(--muted);
}
.tp-facts-grid dd {
  margin: 1px 0 0;
  color: var(--strong);
  font-size: 13px;
  font-weight: 500;
}
.tp-star-box {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 6%, transparent);
}
.tp-star-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--gold);
}
.tp-lock {
  margin-top: 10px;
  color: var(--cinnabar) !important;
}
.tp-star-conds {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}
.tp-star-conds small {
  color: var(--muted);
}
.tp-actions {
  display: flex;
  justify-content: stretch;
  margin-top: 14px;
}
.tp-enter-btn {
  width: 100%;
  min-height: 42px;
}
/* 底部累计历练所得条 */
.tp-milestones {
  display: grid;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--gold) 9%, var(--paper));
}
.tp-milestone-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tp-milestone-bar-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.tp-milestone-bar-info h3 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 2px;
}
.tp-milestone-total {
  font-size: 12px;
  color: var(--muted);
}
.tp-milestone-badge {
  padding: 1px 8px;
  border: 1px solid color-mix(in srgb, var(--cinnabar) 45%, transparent);
  border-radius: 999px;
  color: var(--cinnabar);
  font-size: 11px;
}
.tp-milestone-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
}
.tp-milestone {
  display: grid;
  gap: 5px;
  align-content: start;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.tp-milestone.claimable {
  border-color: var(--gold);
}
.tp-milestone.claimed {
  opacity: 0.6;
}
.tp-milestone b {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 1px;
}
.tp-milestone-reward {
  color: var(--gold);
  font-size: 12px;
}
.tp-milestone small {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.tp-milestone-done {
  color: var(--jade);
  font-size: 12px;
}
.tp-modal-enter-active,
.tp-modal-leave-active {
  transition: opacity 180ms ease;
}
.tp-modal-enter-from,
.tp-modal-leave-to {
  opacity: 0;
}
@media (min-width: 721px) {
  .tp-node:nth-child(even) {
    transform: translateY(16px);
  }
  .tp-node:nth-child(even):hover:not(:disabled) {
    transform: translateY(14px);
  }
  .tp-path-stage {
    padding-bottom: 34px;
  }
}
@media (max-width: 720px) {
  .tp-node-map {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .tp-node:not(:last-child)::after {
    display: none;
  }
  .tp-detail-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .tp-detail-art {
    height: 140px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tp-node,
  .tp-modal-enter-active,
  .tp-modal-leave-active {
    transition: none;
  }
}
</style>
