<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { btnLabel } from '../../copy';
import InkIcon from '../InkIcon.vue';
import SceneImage from '../SceneImage.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../ui/SegmentedTabs.vue';
import type { PanelAction, SectModel } from '../panel-model';
import { sectDirectionSceneKey, sectEmblemSceneKey, type SceneAssetKey } from '../../scene-assets';
import { resolveUiEmpty } from '../../ui-art';
import { formatCount, useExpandable } from './panel-utils';

type SectTab = 'halls' | 'tasks' | 'skills';

const props = defineProps<{
  sect: SectModel;
  canAct: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
}>();

/** P0 批次八接线：宗门空态场景图（山门牌坊）。 */
const sectEmptyArt = resolveUiEmpty('ui_empty_sect');
const activeTab = ref<SectTab>('halls');
const { isExpanded, toggleExpanded, visibleItems } = useExpandable();

function hallIndexOf(name: string): number {
  const sectData = CONTENT.SECT as { halls?: unknown } | undefined;
  const halls = Array.isArray(sectData?.halls) ? (sectData!.halls as string[]) : [];
  return halls.indexOf(name);
}

const sectBanner = computed<SceneAssetKey>(() =>
  sectDirectionSceneKey(hallIndexOf(String(props.sect.hallName ?? ''))),
);
const sectEmblem = computed<SceneAssetKey>(() =>
  sectEmblemSceneKey(hallIndexOf(String(props.sect.hallName ?? ''))),
);
const sectTabs = computed<SegmentedTabItem[]>(() => [
  { id: 'halls', label: '殿堂与建筑', badge: props.sect.buildings.length, tone: 'jade' },
  { id: 'tasks', label: '宗门差事', badge: props.sect.tasks.length, tone: 'gold' },
  { id: 'skills', label: '贡献换术法', badge: props.sect.skills.length },
]);
</script>

<template>
  <div class="gp-page">
    <div v-if="sect.joined" class="play-split sp-split">
      <aside class="play-split-stage sp-stage" aria-label="宗门总览">
        <header class="sp-hero">
          <SceneImage :asset-key="sectBanner" alt="宗门山门" class="sp-hero-bg" eager />
          <div class="sp-hero-scrim" aria-hidden="true" />
          <SceneImage :asset-key="sectEmblem" alt="宗门徽记" class="sp-emblem" />
          <span class="play-frosted sp-rank-pill">{{ sect.rankName }}</span>
          <div class="sp-hero-copy">
            <h3>宗门</h3>
            <p>
              {{ sect.name }} · {{ sect.hallName
              }}<span v-if="sect.peakName !== '—'"> · {{ sect.peakName }}</span>
            </p>
          </div>
        </header>

        <div class="sp-stage-body">
          <dl class="sp-facts tnum">
            <div class="sp-fact">
              <dt>贡献</dt>
              <dd>{{ formatCount(sect.contribution) }}</dd>
            </div>
            <div class="sp-fact">
              <dt>声望</dt>
              <dd>{{ formatCount(sect.prestige) }}</dd>
            </div>
            <div class="sp-fact">
              <dt>派系</dt>
              <dd>{{ sect.factionName }}</dd>
            </div>
            <div v-if="sect.nextRankName" class="sp-fact">
              <dt>晋升</dt>
              <dd>{{ sect.nextRankName }} · {{ sect.nextRankNeed }}</dd>
            </div>
          </dl>
          <p v-if="sect.rankDescription" class="note sp-desc">{{ sect.rankDescription }}</p>
          <button
            class="btn sp-promo-btn"
            type="button"
            data-testid="sect-promotion"
            :disabled="!canAct || !sect.promotion || !!sect.promotion?.disabledReason"
            :title="sect.promotion?.disabledReason"
            @click="emit('run', sect.promotion)"
          >
            {{ sect.promotion?.disabledReason ?? sect.promotion?.label ?? '暂不可用' }}
          </button>
          <div class="sp-hall-actions" data-testid="sect-summary-actions">
            <button
              class="btn sm"
              type="button"
              data-testid="sect-duty"
              :disabled="!canAct || !sect.duty || !!sect.duty.disabledReason"
              :title="sect.duty?.disabledReason"
              @click="emit('run', sect.duty)"
            >
              {{ sect.duty?.disabledReason ?? btnLabel('btn.act', '领一桩差事') }}
            </button>
            <button
              class="btn ghost sm"
              type="button"
              data-testid="sect-tournament"
              :disabled="!canAct || !sect.tournament || !!sect.tournament.disabledReason"
              :title="sect.tournament?.disabledReason"
              @click="emit('run', sect.tournament)"
            >
              {{ sect.tournament?.disabledReason ?? btnLabel('btn.breakthrough', '赴宗门大比') }}
            </button>
          </div>
        </div>
      </aside>

      <div class="play-split-pane sp-main">
        <SegmentedTabs
          :model-value="activeTab"
          :items="sectTabs"
          aria-label="宗门事务"
          @update:model-value="(id) => (activeTab = id as SectTab)"
        />

        <section
          v-show="activeTab === 'halls'"
          class="play-card sp-card"
          aria-labelledby="gp-sect-build-title"
        >
          <header class="sp-card-head">
            <div>
              <h4 id="gp-sect-build-title">殿堂与建筑</h4>
              <span class="note">派系月俸不同，建筑以贡献重修</span>
            </div>
            <span class="wd-badge ink">{{ sect.factionName }}</span>
          </header>
          <div class="sp-scroll sp-build-grid">
            <article v-for="b in sect.buildings" :key="b.id" class="gp-card sp-build-card">
              <div class="sp-build-top">
                <strong>{{ b.name }}</strong>
                <span class="wd-badge ink">{{ b.level }} 级</span>
              </div>
              <p class="note sp-build-eff">{{ b.effect || '尚未重修' }}</p>
              <button
                class="btn sm"
                type="button"
                :disabled="!canAct || !b.action || !!b.action.disabledReason"
                :title="b.action?.disabledReason"
                @click="emit('run', b.action)"
              >
                {{ b.action?.disabledReason ?? b.action?.label ?? '—' }}
              </button>
            </article>
          </div>
          <div
            v-if="sect.factions.length && sect.factionName === '未择'"
            class="gp-faction-row"
            data-testid="sect-factions"
          >
            <span class="note">择脉而入：</span>
            <button
              v-for="f in sect.factions"
              :key="f.id"
              class="btn ghost sm"
              type="button"
              :disabled="!canAct || !f.action || !!f.action.disabledReason"
              :title="f.action?.disabledReason ?? f.stance"
              @click="emit('run', f.action)"
            >
              {{ btnLabel('btn.confirm', '择定') }} · {{ f.name }}
            </button>
          </div>
        </section>

        <section
          v-show="activeTab === 'tasks'"
          class="play-card sp-card"
          aria-labelledby="gp-tasks-title"
        >
          <header class="sp-card-head">
            <h4 id="gp-tasks-title">宗门差事</h4>
            <span class="wd-badge ink">{{ sect.tasks.length }} 项</span>
          </header>
          <div
            v-if="sect.tasks.length"
            id="gp-tasks-grid"
            class="sp-scroll gp-card-grid wd-itemgrid"
          >
            <article
              v-for="task in visibleItems(sect.tasks, 'sect-tasks')"
              :key="task.id"
              class="gp-card wd-item"
            >
              <div class="wd-item-art" aria-hidden="true">
                <InkIcon name="authority" :size="24" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name">{{ task.name }}</b>
                  <span class="wd-item-tags">
                    <span class="wd-badge gold">贡献 +{{ task.contribution }}</span>
                  </span>
                </div>
                <p v-if="task.description" class="gp-desc note">{{ task.description }}</p>
                <p class="note">受伤风险 {{ formatCount(task.risk * 100) }}%</p>
                <button
                  class="gp-button btn"
                  type="button"
                  :disabled="!canAct || !task.action"
                  @click="emit('run', task.action)"
                >
                  {{ task.action?.label ?? '暂不可用' }}
                </button>
              </div>
            </article>
          </div>
          <div v-if="sect.tasks.length > 8" class="gp-disclosure">
            <button
              class="gp-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('sect-tasks')"
              aria-controls="gp-tasks-grid"
              @click="toggleExpanded('sect-tasks')"
            >
              {{ isExpanded('sect-tasks') ? '收起' : '展开全部' }}
            </button>
          </div>
          <p v-if="!sect.tasks.length" class="gp-empty empty">宗门暂无可领取的差事。</p>
        </section>

        <section
          v-show="activeTab === 'skills'"
          class="play-card sp-card"
          aria-labelledby="gp-skills-title"
        >
          <header class="sp-card-head">
            <h4 id="gp-skills-title">贡献换术法</h4>
            <span class="wd-badge ink">{{ sect.skills.length }} 项</span>
          </header>
          <div
            v-if="sect.skills.length"
            id="gp-skills-grid"
            class="sp-scroll gp-card-grid wd-itemgrid"
          >
            <article
              v-for="skill in visibleItems(sect.skills, 'sect-skills')"
              :key="skill.id"
              class="gp-card wd-item"
            >
              <div class="wd-item-art" aria-hidden="true">
                <InkIcon name="shentong" :size="24" />
              </div>
              <div class="wd-item-copy">
                <div class="gp-card-title wd-item-heading">
                  <b class="wd-item-name">{{ skill.name }}</b>
                  <span class="wd-item-tags">
                    <span class="wd-badge ink">{{ skill.level }}</span>
                  </span>
                </div>
                <div class="gp-card-foot wd-item-meta">
                  <span class="wd-item-count">需 {{ formatCount(skill.price) }} 贡献</span>
                </div>
                <button
                  class="gp-button btn ghost"
                  type="button"
                  :disabled="!canAct || !skill.action || !!skill.action?.disabledReason"
                  :title="skill.action?.disabledReason"
                  @click="emit('run', skill.action)"
                >
                  {{ skill.action?.disabledReason ?? skill.action?.label ?? '暂不可用' }}
                </button>
              </div>
            </article>
          </div>
          <div v-if="sect.skills.length > 8" class="gp-disclosure">
            <button
              class="gp-disclosure-button btn ghost sm"
              type="button"
              :aria-expanded="isExpanded('sect-skills')"
              aria-controls="gp-skills-grid"
              @click="toggleExpanded('sect-skills')"
            >
              {{ isExpanded('sect-skills') ? '收起' : '展开全部' }}
            </button>
          </div>
          <p v-if="!sect.skills.length" class="gp-empty empty">藏经阁暂无可换取术法。</p>
        </section>
      </div>
    </div>

    <div v-else class="play-card sp-empty-wrap">
      <header class="gp-heading">
        <div>
          <h3>宗门</h3>
          <p class="note">领取差事积累贡献，换取术法或晋升职位。</p>
        </div>
      </header>
      <div class="gp-empty empty gp-sect-empty">
        <img
          v-if="sectEmptyArt"
          :src="sectEmptyArt"
          alt=""
          aria-hidden="true"
          draggable="false"
          class="gp-sect-empty-art"
        />
        <b>尚未加入宗门</b>
        <p>当前以散修身份行走，宗门差事与藏经阁尚未开放。</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* C2：宗门主景只占页头；值守/派系/大比/晋升并在摘要旁，下方事务页签满宽。 */
.sp-split.play-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  align-items: start;
}
.sp-split .sp-stage {
  position: static;
  display: grid;
  gap: 10px;
  min-height: 0;
  max-height: none;
  justify-content: flex-start;
  overflow: visible;
  border: 0;
  background: transparent;
  box-shadow: none;
}
.sp-hero {
  position: relative;
  flex: none;
  height: clamp(104px, 15vh, 138px);
  aspect-ratio: auto;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 30%, var(--edge));
  border-radius: var(--radius-card);
  background: var(--paper2);
}
.sp-hero-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.sp-hero-scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(19, 23, 20, 0.24) 0%,
    rgba(19, 23, 20, 0.08) 42%,
    rgba(19, 23, 20, 0.8) 100%
  );
}
.sp-emblem {
  position: absolute;
  top: 9px;
  left: 9px;
  z-index: 1;
  width: 38px;
  height: 38px;
  border-radius: 8px;
  border: 1px solid rgba(255, 250, 238, 0.48);
  overflow: hidden;
}
.sp-rank-pill {
  position: absolute;
  top: 9px;
  right: 9px;
  z-index: 1;
  padding: 2px 9px;
  font-size: 11.5px;
}
.sp-hero-copy {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 10px;
  z-index: 1;
}
.sp-hero-copy h3 {
  margin: 0;
  color: #f7f1e4;
  font-family: var(--font-title);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: 3px;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
}
.sp-hero-copy p {
  margin: 2px 0 0;
  color: rgba(247, 241, 228, 0.88);
  font-size: 11.5px;
}
.sp-stage-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 0;
}
.sp-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  flex: 1 1 100%;
}
.sp-fact {
  display: grid;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.sp-fact dt {
  color: var(--muted);
  font-size: 10.5px;
}
.sp-fact dd {
  margin: 0;
  color: var(--strong);
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-desc {
  flex: 1 1 100%;
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
}
.sp-promo-btn {
  flex: none;
  width: auto;
  min-width: 140px;
  min-height: 34px;
  border-radius: 999px;
}
.sp-hall-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}
.sp-main {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.sp-card {
  display: grid;
  gap: 10px;
}
.sp-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}
.sp-card-head h4 {
  margin: 0;
}
.sp-scroll {
  max-height: clamp(240px, 48vh, 420px);
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
}
.sp-build-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
  gap: 8px;
}
.sp-build-card {
  display: grid;
  gap: 6px;
  padding: 9px 10px;
}
.sp-build-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.sp-build-eff {
  margin: 0;
  font-size: 12px;
}
.sp-hall-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px dashed var(--edge-faint);
}
.sp-empty-wrap {
  display: grid;
  gap: 8px;
}
</style>
