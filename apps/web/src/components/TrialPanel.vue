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
      <div>
        <span class="eyebrow">重复历练</span>
        <h2>历练</h2>
        <p>按州的线性关卡链。破关得常驻奖励，可重复挑战刷星。</p>
      </div>
      <div class="tp-summary">
        <span
          >已通关 <b>{{ clearedCount }}/{{ regionTrials.length }}</b></span
        >
        <span
          >★<b>{{ starSum }}/{{ starMax }}</b></span
        >
      </div>
    </header>

    <SceneImage
      v-if="regionBanner"
      :asset-key="regionBanner"
      :alt="`${REGIONS.find((r) => r.id === activeRegion)?.name}州境`"
      class="tp-region-art"
      eager
    />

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
        <span class="tp-node-index">{{ index + 1 }}</span>
        <span v-if="trialArt(trial) && !trial.locked" class="tp-node-art">
          <SceneImage :asset-key="trialArt(trial)!" :alt="trial.bossName || trial.name" />
        </span>
        <span class="tp-node-name">{{ trial.locked ? '？？？' : trial.name }}</span>
        <span class="tp-node-star" aria-hidden="true">{{
          trial.cleared ? '★'.repeat(trial.starRating) : trial.locked ? '🔒' : '◇'
        }}</span>
      </button>
    </div>

    <Transition name="tp-modal">
      <article v-if="selected" class="tp-detail panel" :data-testid="`trial-detail-${selected.id}`">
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
          <dl class="tp-facts">
            <dt>地点</dt>
            <dd>{{ selectedPlaceName }}</dd>
            <dt>步数</dt>
            <dd>{{ selected.steps }}</dd>
            <dt v-if="selected.bossName">关卡 Boss</dt>
            <dd v-if="selected.bossName">{{ selected.bossName }}</dd>
            <dt>星级</dt>
            <dd>{{ '★'.repeat(selected.starRating) || '未通关' }}</dd>
            <dt>评星条件</dt>
            <dd class="tp-star-conds">
              <span v-for="cond in selected.starConds" :key="cond.stars">
                {{ '★'.repeat(cond.stars) }} {{ cond.text }}
              </span>
              <small>{{ selected.nextStarHint }}</small>
            </dd>
            <dt v-if="selected.clearCount">通关次数</dt>
            <dd v-if="selected.clearCount">{{ selected.clearCount }}</dd>
          </dl>
        </div>
        <p v-if="selected.locked" class="note tp-lock">{{ selected.lockText }}</p>
        <p v-else-if="!selectedInRegion" class="note tp-lock">须前往{{ selectedRegionName }}</p>
        <div class="tp-actions">
          <button
            type="button"
            class="btn"
            data-testid="trial-enter"
            :disabled="game.phase !== 'play' || !inRegion(selected) || selected.locked"
            @click="enter(selected)"
          >
            {{ selected.cleared ? '再次挑战' : '前往破关' }}
          </button>
        </div>
      </article>
    </Transition>

    <section v-if="milestones.length" class="tp-milestones" aria-label="历练累计星数奖励">
      <header class="tp-milestone-head">
        <div>
          <h3>累计历练所得</h3>
          <p class="note">诸州星数合计 {{ totalStars }}★；达到门槛即可一键领取，不占历练次数。</p>
        </div>
      </header>
      <div class="tp-milestone-row">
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
  min-width: 0;
}
.tp-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 12px;
}
.tp-head h2 {
  margin: 2px 0 4px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 30px;
  font-weight: 400;
  letter-spacing: 6px;
}
.tp-head p {
  margin: 0;
  color: var(--muted);
}
.tp-summary {
  display: flex;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.tp-summary span {
  padding: 7px 10px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--muted);
  font-size: 12px;
}
.tp-summary b {
  color: var(--gold);
}
.tp-region-art {
  height: clamp(88px, 13vw, 132px);
  margin-bottom: 12px;
}
.tp-regions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  margin-bottom: 14px;
}
.tp-node-map {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
}
.tp-node {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--ink);
  font: inherit;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    transform 150ms ease;
}
.tp-node:hover:not(:disabled) {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.tp-node:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.tp-node.cleared {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 8%, var(--panel-surface));
}
.tp-node.current {
  border-color: var(--gold);
  box-shadow: 0 0 0 2px var(--gold-dim);
}
.tp-node.open {
  border-color: var(--gold-bright, var(--gold));
}
.tp-node-index {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--edge);
  border-radius: 50%;
  color: var(--muted);
  font-size: 11px;
}
.tp-node.cleared .tp-node-index {
  border-color: var(--jade);
  color: var(--jade);
}
.tp-node-name {
  overflow-wrap: anywhere;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 2px;
}
.tp-node-star {
  font-size: 11px;
  color: var(--gold);
}
/* L4：关卡缩略图直接上节点，不必点开详情才看到 Boss（复用已入库立绘，0 生图） */
.tp-node-art {
  display: block;
  width: 34px;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: 3px;
  line-height: 0;
}
.tp-node-art :deep(.scene-image) {
  border: 0;
  border-radius: 0;
}
.tp-node-art :deep(.scene-image::after) {
  display: none;
}
.tp-detail {
  margin-top: 14px;
  padding: 16px;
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
  font-size: 24px;
  letter-spacing: 3px;
}
.tp-detail-head p {
  margin: 0;
}
.tp-detail-body {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 12px;
}
.tp-detail-art {
  height: 160px;
}
.tp-facts {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 6px 12px;
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.tp-facts dt {
  color: var(--muted);
}
.tp-facts dd {
  margin: 0;
  color: var(--strong);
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
.tp-milestones {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--edge-faint);
}
.tp-milestone-head h3 {
  margin: 0 0 2px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 3px;
}
.tp-milestone-head p {
  margin: 0;
}
.tp-milestone-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
  margin-top: 10px;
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
.tp-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
.tp-modal-enter-active,
.tp-modal-leave-active {
  transition:
    opacity 180ms ease,
    transform 180ms ease;
}
.tp-modal-enter-from,
.tp-modal-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
@media (max-width: 720px) {
  .tp-head {
    flex-direction: column;
  }
  .tp-detail-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .tp-node-map {
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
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
