<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  WORLD_ACTIONS,
  getDungeonInfo,
  toLegacyView,
  type DungeonInfo,
  type DungeonReward,
} from '@wendao/core';
import { useGame } from '../stores/game';
import SceneImage from './SceneImage.vue';
import InkIcon from './InkIcon.vue';
import InkSelect, { type InkSelectOption } from './ui/InkSelect.vue';
import {
  dungeonBossSceneKey,
  dungeonSceneKey,
  regionSceneKey,
  type SceneAssetKey,
} from '../scene-assets';

interface DungeonRow {
  id: string;
  name: string;
  region: string;
  minRealm: number;
  minPos?: number;
  entryCost: number;
  cooldownTurns: number;
  desc: string;
  artKey?: string;
  bossName: string;
  rooms: string[];
  known: boolean;
  cleared: boolean;
  best: number | null;
  cooldown: number;
}

interface RoomOption {
  key: string;
  label: string;
  note?: string;
  effect?: string;
  cost?: unknown;
  requiresFlag?: string;
  requireFlag?: string;
}

const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const round = (value: unknown): string => Math.round(num(value)).toLocaleString('zh-CN');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const emptyInfo: DungeonInfo = {
  current: null,
  dungeons: [],
  known: {},
  cleared: {},
  best: {},
  cooldown: {},
  window: {},
};
const info = computed<DungeonInfo>(() =>
  game.state ? getDungeonInfo(game.state, CONTENT) : emptyInfo,
);
const dungeons = computed(() => info.value.dungeons as unknown as DungeonRow[]);
const current = computed(() => info.value.current);
const currentDungeon = computed(
  () => dungeons.value.find((item) => item.id === current.value?.id) ?? null,
);
const room = computed(() => current.value?.roomInfo ?? null);
const options = computed(() => (room.value?.options ?? []) as unknown as RoomOption[]);
const pendingReward = computed(() => current.value?.pendingReward ?? []);
const turn = computed(() => game.state?.meta.turn ?? 0);
const cultivation = computed(() => record(game.state?.domains.cultivate));
const realm = computed(() =>
  cultivation.value.cultivation === 'shen'
    ? num(cultivation.value.pillar)
    : num(cultivation.value.xRealm),
);
const pos = computed(() => num(cultivation.value.pos));
const regions = computed(() => {
  const value = CONTENT.REGIONS;
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
});
const regionName = (id: string): string =>
  String(regions.value.find((item) => item.id === id)?.name ?? id);
const sceneKey = (dungeon: DungeonRow | null): SceneAssetKey | null =>
  dungeon ? dungeonSceneKey(dungeon.id) : null;
const bossSceneKey = (dungeon: DungeonRow | null): SceneAssetKey | null =>
  dungeon ? dungeonBossSceneKey(dungeon.id) : null;
// P3：当前所在州的小横幅（zhou_*），不在五州或无图时回退。
const regionBannerKey = computed<SceneAssetKey | null>(() => regionSceneKey(legacy.value.place));
const windowUntil = (dungeon: DungeonRow): number => num(info.value.window[dungeon.id]);
const regionFilter = ref<'all' | 'here'>('all');
const filterOptions = computed<InkSelectOption[]>(() => [
  { value: 'all', label: '全部州境', count: dungeons.value.length },
  {
    value: 'here',
    label: '当前所在州',
    count: dungeons.value.filter((d) => d.region === legacy.value.place).length,
  },
]);
const shownDungeons = computed(() =>
  regionFilter.value === 'here'
    ? dungeons.value.filter((d) => d.region === legacy.value.place)
    : dungeons.value,
);

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}

function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}

function enterReason(dungeon: DungeonRow, difficulty: 'normal' | 'hard'): string {
  if (current.value) return '已有秘境正在进行';
  if (game.phase !== 'play') return '当前不可进入';
  if (legacy.value.place !== dungeon.region) return `须前往${regionName(dungeon.region)}`;
  if (
    realm.value < dungeon.minRealm ||
    (dungeon.minPos !== undefined && pos.value < dungeon.minPos)
  )
    return '境界或神职未至';
  if (difficulty === 'hard' && !dungeon.cleared) return '首通常境后开放险境';
  if (dungeon.cooldown > turn.value) return `冷却至第 ${dungeon.cooldown} 旬`;
  if (num(legacy.value.stones) < dungeon.entryCost) return `灵石不足（需 ${dungeon.entryCost}）`;
  return '';
}

function optionReason(option: RoomOption): string {
  const required = option.requiresFlag ?? option.requireFlag;
  if (required && !current.value?.flags[required]) return '条件未满足';
  if (typeof option.cost === 'number' && num(legacy.value.stones) < option.cost)
    return `灵石不足（需 ${option.cost}）`;
  if (option.cost && typeof option.cost === 'object' && !Array.isArray(option.cost)) {
    for (const [key, value] of Object.entries(option.cost as Record<string, unknown>)) {
      if (num(legacy.value[key]) < num(value)) return '资源不足';
    }
  }
  return '';
}

function rewardName(reward: DungeonReward): string {
  for (const key of [
    'MATERIAL_EXT',
    'PILL_EXT',
    'TALISMANS',
    'GONGFA',
    'DAOSHU',
    'ARTIFACT_EXT',
    'ARRAY_DISKS',
    'RECIPES',
  ]) {
    const value = CONTENT[key];
    if (!Array.isArray(value)) continue;
    const found = value.find(
      (item) => item && typeof item === 'object' && record(item).id === reward.refId,
    );
    if (found) return String(record(found).name ?? reward.refId);
  }
  return reward.refId || reward.kind;
}

function rewardKind(kind: string): string {
  return (
    {
      material: '材料',
      pill: '丹药',
      talisman: '符箓',
      relic: '遗物',
      gongfa: '功法',
      book: '道书',
      artifact: '法宝',
      disk: '阵盘',
      recipe: '丹方',
      natalXp: '本命经验',
      beastBond: '灵兽羁绊',
      fame: '声望',
      clue: '线索',
    }[kind] ?? kind
  );
}
</script>

<template>
  <section class="dungeon-panel" aria-label="秘境副本面板">
    <header class="dungeon-hero">
      <SceneImage
        v-if="regionBannerKey"
        :asset-key="regionBannerKey"
        :alt="`${regionName(String(legacy.place ?? ''))}州境`"
        class="dungeon-hero-art"
      />
      <div class="dungeon-hero-wash" aria-hidden="true"></div>
      <div class="dungeon-hero-copy">
        <span class="dungeon-hero-eyebrow">重复试炼</span>
        <h2>秘境副本</h2>
        <p>选本、备物、入局；房间推进与真实战斗共用同一套存档和战术时钟。</p>
      </div>
      <div class="dungeon-summary">
        <span class="dungeon-stat"
          >已通关
          <b class="tnum">{{
            Object.values(info.cleared).reduce((sum, item) => sum + item.count, 0)
          }}</b></span
        >
        <span class="dungeon-stat"
          >进行中 <b class="tnum">{{ current ? 1 : 0 }}</b></span
        >
      </div>
    </header>

    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <p v-else-if="game.notice" class="ok" role="status">{{ game.notice }}</p>

    <template v-if="current && currentDungeon">
      <section class="dungeon-run">
        <div class="run-art">
          <SceneImage
            v-if="sceneKey(currentDungeon)"
            :asset-key="sceneKey(currentDungeon)!"
            :alt="`${currentDungeon.name}入口`"
            eager
          />
          <div class="run-art__wash" aria-hidden="true"></div>
          <div class="run-art__title">
            <span
              >{{ regionName(currentDungeon.region) }} ·
              {{ current.difficulty === 'hard' ? '险境' : '常境' }}</span
            >
            <h3>{{ currentDungeon.name }}</h3>
            <p>{{ currentDungeon.desc }}</p>
          </div>
        </div>

        <div class="run-body">
          <div class="room-head">
            <div>
              <span class="room-index"
                >房间 {{ current.room + 1 }} / {{ currentDungeon.rooms.length }}</span
              >
              <h3>{{ room?.title || '秘境深处' }}</h3>
            </div>
            <span class="room-type">{{ room?.type || 'explore' }}</span>
          </div>
          <div class="route-track" aria-label="秘境房间进度">
            <i
              v-for="(roomId, index) in currentDungeon.rooms"
              :key="roomId"
              :class="{ done: index < current.room, active: index === current.room }"
            ></i>
          </div>

          <template v-if="pendingReward.length">
            <div class="reward-heading">
              <span class="eyebrow">三选一 · 潮痕只够带走一份</span>
              <h4>秘境造化</h4>
              <p>选择一份奖励；其余造化将随秘境沉寂。</p>
            </div>
            <div class="reward-grid">
              <article v-for="reward in pendingReward" :key="reward.id" class="reward-card">
                <span class="reward-rank">{{ reward.rank }}</span>
                <small>{{ rewardKind(reward.kind) }}</small>
                <h4>{{ rewardName(reward) }}</h4>
                <p>数量 ×{{ reward.count }}{{ reward.unique ? ' · 唯一' : '' }}</p>
                <button
                  type="button"
                  class="btn"
                  :disabled="!can('do_dungeonclaim')"
                  @click="run('do_dungeonclaim', [reward.id])"
                >
                  取走此物
                </button>
              </article>
            </div>
          </template>

          <template v-else>
            <p class="room-text">{{ room?.text || '前路未明，暂无可执行选项。' }}</p>
            <div v-if="room?.type === 'boss' && bossSceneKey(currentDungeon)" class="boss-portrait">
              <SceneImage
                :asset-key="bossSceneKey(currentDungeon)!"
                :alt="`${currentDungeon.bossName}立绘`"
              />
              <span>{{ currentDungeon.bossName }}</span>
            </div>
            <div class="option-list">
              <button
                v-for="option in options"
                :key="option.key"
                :data-testid="'dungeon-choice-' + option.key"
                type="button"
                class="dungeon-option"
                :disabled="!can('do_dungeonchoose') || !!optionReason(option)"
                @click="run('do_dungeonchoose', [option.key])"
              >
                <InkIcon
                  :name="
                    option.effect === 'combat' || option.effect === 'boss'
                      ? 'attack'
                      : option.effect === 'retreat'
                        ? 'flee'
                        : option.effect === 'mpHeal'
                          ? 'rest'
                          : 'dao'
                  "
                  :size="22"
                />
                <span
                  ><b>{{ option.label }}</b
                  ><small>{{ optionReason(option) || option.note }}</small></span
                >
                <em>{{ option.effect }}</em>
              </button>
            </div>
          </template>

          <div class="run-footer">
            <span
              >暂存战利品 {{ current.loot.length }} 件 · 路线 {{ current.route.length }} 步</span
            >
            <button
              type="button"
              class="btn ghost danger"
              :disabled="!can('do_dungeonretreat')"
              @click="run('do_dungeonretreat')"
            >
              {{ current.room === 0 ? '入口退出 · 不耗时' : '深处撤退 · 保留半数' }}
            </button>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <div class="dungeon-toolbar">
        <span class="note tnum">共 {{ shownDungeons.length }} 处秘境</span>
        <InkSelect
          :model-value="regionFilter"
          :options="filterOptions"
          prefix="筛选"
          aria-label="筛选秘境州境"
          :active-highlight="regionFilter !== 'all'"
          @update:model-value="(v) => (regionFilter = v as 'all' | 'here')"
        />
      </div>
      <div class="dungeon-grid">
        <article v-for="dungeon in shownDungeons" :key="dungeon.id" class="dungeon-card">
          <div class="dungeon-card__art">
            <SceneImage
              v-if="sceneKey(dungeon)"
              :asset-key="sceneKey(dungeon)!"
              :alt="`${dungeon.name}横幅`"
            />
            <div class="dungeon-card__wash" aria-hidden="true"></div>
            <SceneImage
              v-if="bossSceneKey(dungeon)"
              :asset-key="bossSceneKey(dungeon)!"
              :alt="`${dungeon.bossName}半立绘`"
              class="dungeon-card__boss"
            />
            <div class="dungeon-card__badges">
              <span class="wd-badge jade">常境</span>
              <span class="wd-badge gold">险境</span>
              <span :class="dungeon.cooldown > turn ? 'wd-badge cinnabar' : 'wd-badge jade'">
                {{ dungeon.cooldown > turn ? `冷却至 ${dungeon.cooldown} 旬` : '冷却已过' }}
              </span>
              <span :class="windowUntil(dungeon) > turn ? 'wd-badge gold' : 'wd-badge ink'">
                {{ windowUntil(dungeon) > turn ? '窗口开' : '窗口闭' }}
              </span>
            </div>
            <span class="dungeon-card__seal">{{ dungeon.cleared ? '通' : '未' }}</span>
            <div class="dungeon-card__title">
              <small>{{ regionName(dungeon.region) }} · 境界 {{ dungeon.minRealm }}</small>
              <h3>{{ dungeon.name }}</h3>
            </div>
          </div>
          <div class="dungeon-card__body">
            <p>{{ dungeon.desc }}</p>
            <dl>
              <div>
                <dt>入场</dt>
                <dd>{{ dungeon.entryCost }} 石</dd>
              </div>
              <div>
                <dt>冷却</dt>
                <dd>{{ dungeon.cooldownTurns }} 旬</dd>
              </div>
              <div>
                <dt>首领</dt>
                <dd>{{ dungeon.bossName }}</dd>
              </div>
              <div>
                <dt>最佳</dt>
                <dd>{{ dungeon.best === null ? '未通' : `${dungeon.best} 旬` }}</dd>
              </div>
            </dl>
            <div class="enter-actions">
              <button
                type="button"
                class="btn"
                :disabled="!!enterReason(dungeon, 'normal')"
                :title="enterReason(dungeon, 'normal')"
                @click="run('do_dungeonenter', [dungeon.id, 'normal'])"
              >
                进入常境
              </button>
              <button
                type="button"
                class="btn ghost"
                :disabled="!!enterReason(dungeon, 'hard')"
                :title="enterReason(dungeon, 'hard')"
                @click="run('do_dungeonenter', [dungeon.id, 'hard'])"
              >
                进入险境
              </button>
            </div>
            <p class="enter-reason">
              {{
                enterReason(dungeon, 'normal') ||
                (dungeon.cleared ? '已首通，可继续重复挑战' : '尚未首通')
              }}
            </p>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.dungeon-panel {
  min-width: 0;
  color: var(--ink);
}
.dungeon-hero {
  position: relative;
  isolation: isolate;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 14px;
  min-height: 94px;
  margin-bottom: 10px;
  padding: 12px 16px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 26%, var(--edge));
  border-radius: var(--radius-card);
  background: #1d2521;
  box-shadow: var(--shadow-1);
}
.dungeon-hero-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: inherit;
}
.dungeon-hero-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.dungeon-hero-wash {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    96deg,
    rgba(14, 19, 17, 0.88) 0%,
    rgba(14, 19, 17, 0.54) 56%,
    rgba(14, 19, 17, 0.34) 100%
  );
}
.dungeon-hero-copy {
  position: relative;
  z-index: 2;
  min-width: 0;
}
.dungeon-hero-eyebrow {
  display: inline-block;
  color: #e7c98f;
  font-size: 11px;
  letter-spacing: 2px;
}
.dungeon-hero-copy h2 {
  margin: 2px 0 3px;
  color: #fff6e6;
  font-family: var(--font-title);
  font-size: 24px;
  font-weight: 500;
  letter-spacing: 4px;
}
.dungeon-hero-copy p {
  margin: 0;
  color: rgba(255, 246, 230, 0.82);
  font-size: 12px;
  line-height: 1.5;
}
.dungeon-card__body p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}
.dungeon-summary {
  position: relative;
  z-index: 2;
  display: flex;
  flex: none;
  gap: 6px;
}
.dungeon-stat {
  padding: 5px 11px;
  border: 1px solid rgba(255, 244, 224, 0.28);
  border-radius: 999px;
  background: rgba(16, 22, 19, 0.62);
  backdrop-filter: blur(6px);
  color: rgba(255, 246, 230, 0.88);
  font-size: 12px;
  white-space: nowrap;
}
.dungeon-stat b {
  margin-left: 3px;
  color: #f2d394;
}
.dungeon-run {
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
.run-art,
.dungeon-card__art {
  position: relative;
  isolation: isolate;
  overflow: hidden;
}
.run-art :deep(.scene-image),
.dungeon-card__art :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.run-art {
  height: 230px;
}
.run-art__wash,
.dungeon-card__wash {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    rgba(15, 18, 16, 0.9),
    rgba(15, 18, 16, 0.28) 72%,
    rgba(15, 18, 16, 0.48)
  );
}
.run-art__title,
.dungeon-card__title {
  position: absolute;
  z-index: 2;
  bottom: 20px;
  left: 22px;
  color: #fff3da;
}
.run-art__title span,
.dungeon-card__title small {
  color: #e2c386;
  font-size: 11px;
  letter-spacing: 2px;
}
.run-art__title h3,
.dungeon-card__title h3 {
  margin: 4px 0;
  font-family: var(--font-title);
  font-weight: 400;
  letter-spacing: 4px;
}
.run-art__title p {
  max-width: 620px;
  margin: 0;
  color: rgba(255, 243, 218, 0.76);
  font-size: 12px;
}
.run-body {
  padding: 18px;
}
.room-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.room-head h3 {
  margin: 3px 0 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 24px;
  font-weight: 400;
  letter-spacing: 3px;
}
.room-index,
.room-type {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1px;
}
.room-type {
  padding: 3px 8px;
  border: 1px solid var(--gold-dim);
  border-radius: 999px;
  color: var(--gold);
}
.route-track {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20px, 1fr));
  gap: 4px;
  margin: 12px 0 16px;
}
.route-track i {
  height: 4px;
  border-radius: 2px;
  background: var(--paper2);
}
.route-track i.done {
  background: var(--jade);
}
.route-track i.active {
  background: var(--gold);
  box-shadow: 0 0 0 2px var(--gold-dim);
}
.room-text {
  color: var(--ink) !important;
  line-height: 1.9;
}
.boss-portrait {
  position: relative;
  width: 180px;
  margin: 12px 0;
}
.boss-portrait :deep(.scene-image) {
  border-color: var(--cinnabar);
}
.boss-portrait span {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 3px 7px;
  border: 1px solid var(--cinnabar);
  border-radius: 3px;
  background: color-mix(in srgb, var(--panel-surface) 88%, transparent);
  color: var(--cinnabar);
  font-size: 11px;
}
.option-list {
  display: grid;
  gap: 8px;
  margin-top: 14px;
}
.dungeon-option {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  font: inherit;
  color: var(--ink);
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--field-surface);
  cursor: pointer;
  transition:
    border-color 150ms ease,
    transform 150ms ease,
    background-color 150ms ease;
}
.dungeon-option > svg {
  color: var(--jade-deep);
}
.dungeon-option b {
  display: block;
  color: var(--strong);
}
.dungeon-option small {
  display: block;
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}
.dungeon-option em {
  color: var(--gold);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 1px;
}
.dungeon-option:hover:not(:disabled) {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.dungeon-option:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.run-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--edge);
  color: var(--muted);
  font-size: 11px;
}
.reward-heading {
  margin: 4px 0 14px;
}
.reward-heading h4 {
  margin: 4px 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 24px;
  font-weight: 400;
  letter-spacing: 3px;
}
.reward-heading p {
  margin: 0;
  color: var(--muted);
}
.reward-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.reward-card {
  position: relative;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-soft);
  background: var(--ink-wash), var(--panel-surface);
}
.reward-rank {
  position: absolute;
  top: 8px;
  right: 10px;
  color: var(--gold-bright);
  font-family: var(--font-title);
  font-size: 28px;
}
.reward-card small {
  color: var(--gold);
  letter-spacing: 2px;
}
.reward-card h4 {
  margin: 10px 0 4px;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 20px;
  font-weight: 400;
}
.reward-card p {
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 12px;
}
.dungeon-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.dungeon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(238px, 1fr));
  gap: 10px;
  max-height: clamp(280px, 56vh, 490px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.dungeon-card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
.dungeon-card__art {
  height: 160px;
}
.dungeon-card__boss {
  position: absolute;
  right: 0;
  bottom: -12%;
  z-index: 2;
  width: 42%;
  height: 132%;
  pointer-events: none;
}
.dungeon-card__boss :deep(.scene-image) {
  height: 100%;
}
.dungeon-card__boss :deep(img) {
  object-position: center top;
}
.dungeon-card__badges {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: calc(100% - 64px);
}
.dungeon-card__title {
  right: 38%;
  bottom: 12px;
  left: 14px;
}
.dungeon-card__seal {
  position: absolute;
  z-index: 2;
  top: 12px;
  right: 12px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid #ffe5cf;
  border-radius: 4px;
  background: rgba(160, 63, 52, 0.86);
  color: #ffe5cf;
  font-family: var(--font-title);
}
.dungeon-card__body {
  padding: 10px 12px;
}
.dungeon-card dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px 10px;
  margin: 8px 0;
}
.dungeon-card dl div {
  min-width: 0;
}
.dungeon-card dt {
  color: var(--muted);
  font-size: 10px;
}
.dungeon-card dd {
  margin: 1px 0 0;
  color: var(--strong);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.enter-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.enter-actions .btn {
  min-height: 32px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
}
.enter-reason {
  min-height: 16px;
  margin-top: 6px !important;
  color: var(--cinnabar) !important;
  font-size: 11px;
}
@media (max-width: 720px) {
  .dungeon-hero {
    align-items: flex-start;
    flex-direction: column;
    padding: 14px;
  }
  .dungeon-summary {
    width: 100%;
  }
  .dungeon-stat {
    flex: 1;
    text-align: center;
  }
  .run-art {
    height: 190px;
  }
  .run-art__title,
  .dungeon-card__title {
    left: 14px;
    bottom: 12px;
  }
  .dungeon-card__art {
    height: 176px;
  }
  .dungeon-card__boss {
    width: 46%;
  }
  .dungeon-card__title {
    right: 42%;
  }
  .dungeon-card__badges {
    top: 10px;
    left: 10px;
    max-width: calc(100% - 56px);
  }
  .run-art__title h3,
  .dungeon-card__title h3 {
    font-size: 22px;
    letter-spacing: 2px;
  }
  .run-body {
    padding: 14px;
  }
  .run-footer {
    align-items: stretch;
    flex-direction: column;
  }
  .reward-grid,
  .dungeon-grid {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dungeon-option {
    transition: none;
  }
  .dungeon-option:hover:not(:disabled) {
    transform: none;
  }
}
</style>
