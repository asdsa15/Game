<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { btnLabel } from '../../copy';
import InkIcon from '../InkIcon.vue';
import SceneImage from '../SceneImage.vue';
import type { PanelAction, SectModel } from '../panel-model';
import { sectDirectionSceneKey, sectEmblemSceneKey, type SceneAssetKey } from '../../scene-assets';
import { resolveUiEmpty } from '../../ui-art';
import { formatCount, useExpandable } from './panel-utils';

const props = defineProps<{
  sect: SectModel;
  canAct: boolean;
}>();

const emit = defineEmits<{
  run: [action: PanelAction | null];
}>();

/** P0 批次八接线：宗门空态场景图（山门牌坊，配合 26 号空态文案键后续接入）。 */
const sectEmptyArt = resolveUiEmpty('ui_empty_sect');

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
</script>

<template>
  <div class="gp-page">
    <!-- F18 接线：宗门横幅（青云宗山门）。 -->
    <div class="gp-sect-banner" aria-hidden="true">
      <SceneImage :asset-key="sectBanner" alt="宗门山门" eager />
      <SceneImage :asset-key="sectEmblem" alt="宗门徽记" class="gp-sect-emblem" />
    </div>
    <header class="gp-heading">
      <div>
        <h3>宗门</h3>
        <p class="note">领取差事积累贡献，换取术法或晋升职位。</p>
      </div>
    </header>

    <template v-if="sect.joined">
      <section class="gp-section wd-section" aria-labelledby="gp-sect-name">
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-sect-name">{{ sect.name }}</h4>
            <span class="note"
              >{{ sect.hallName
              }}<span v-if="sect.peakName !== '—'"> · {{ sect.peakName }}</span></span
            >
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge jade">{{ sect.rankName }}</span>
          </div>
        </header>
        <div class="wd-section-body">
          <dl class="gp-facts">
            <dt>职位</dt>
            <dd>{{ sect.rankName }}</dd>
            <dt>贡献</dt>
            <dd>{{ formatCount(sect.contribution) }}</dd>
            <dt>声望</dt>
            <dd>{{ formatCount(sect.prestige) }}</dd>
            <dt>派系</dt>
            <dd>{{ sect.factionName }}</dd>
            <dt v-if="sect.nextRankName">晋升</dt>
            <dd v-if="sect.nextRankName">
              {{ sect.nextRankName }} · 需 {{ sect.nextRankNeed }} 贡献
            </dd>
          </dl>
          <p v-if="sect.rankDescription" class="note">{{ sect.rankDescription }}</p>
          <button
            class="gp-button btn gp-wide"
            type="button"
            :disabled="!canAct || !sect.promotion || !!sect.promotion?.disabledReason"
            :title="sect.promotion?.disabledReason"
            @click="emit('run', sect.promotion)"
          >
            {{ sect.promotion?.disabledReason ?? sect.promotion?.label ?? '暂不可用' }}
          </button>
        </div>
      </section>

      <section class="gp-section wd-section" aria-labelledby="gp-sect-build-title">
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-sect-build-title">殿堂与建筑</h4>
            <span class="note">派系月俸不同，建筑以贡献重修</span>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ sect.factionName }}</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div class="gp-card-grid wd-itemgrid">
            <article v-for="b in sect.buildings" :key="b.id" class="gp-card wd-item">
              <div class="wd-item-main">
                <strong>{{ b.name }}</strong>
                <span class="wd-badge ink">{{ b.level }} 级</span>
              </div>
              <p class="note">{{ b.effect || '尚未重修' }}</p>
              <button
                class="gp-button btn sm"
                type="button"
                :disabled="!canAct || !b.action || !!b.action.disabledReason"
                :title="b.action?.disabledReason"
                @click="emit('run', b.action)"
              >
                {{ b.action?.disabledReason ?? b.action?.label ?? '—' }}
              </button>
            </article>
          </div>
          <div v-if="sect.factions.length && sect.factionName === '未择'" class="gp-faction-row">
            <p class="note">入哪一脉，往后月俸与差事都不同：</p>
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
          <button
            class="gp-button btn gp-wide"
            type="button"
            :disabled="!canAct || !sect.duty || !!sect.duty.disabledReason"
            :title="sect.duty?.disabledReason"
            @click="emit('run', sect.duty)"
          >
            {{ sect.duty?.disabledReason ?? btnLabel('btn.act', '领一桩差事') }}
          </button>
          <button
            class="gp-button btn gp-wide"
            type="button"
            :disabled="!canAct || !sect.tournament || !!sect.tournament.disabledReason"
            :title="sect.tournament?.disabledReason"
            @click="emit('run', sect.tournament)"
          >
            {{ sect.tournament?.disabledReason ?? btnLabel('btn.breakthrough', '赴宗门大比') }}
          </button>
        </div>
      </section>

      <section class="gp-section wd-section" aria-labelledby="gp-tasks-title">
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-tasks-title">宗门差事</h4>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ sect.tasks.length }} 项</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="sect.tasks.length" id="gp-tasks-grid" class="gp-card-grid wd-itemgrid">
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
        </div>
      </section>

      <section class="gp-section wd-section" aria-labelledby="gp-skills-title">
        <header class="gp-section-head wd-section-head">
          <div class="wd-section-heading">
            <h4 id="gp-skills-title">贡献换术法</h4>
          </div>
          <div class="wd-section-head-right">
            <span class="wd-badge ink">{{ sect.skills.length }} 项</span>
          </div>
        </header>
        <div class="wd-section-body">
          <div v-if="sect.skills.length" id="gp-skills-grid" class="gp-card-grid wd-itemgrid">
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
        </div>
      </section>
    </template>
    <div v-else class="gp-empty empty gp-sect-empty">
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
</template>
