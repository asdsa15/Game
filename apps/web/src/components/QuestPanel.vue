<script setup lang="ts">
/**
 * 委托面板（F19）。
 *
 * 与 GoalBar 的分工：目标条说"现在最该做什么"（即时建议，随时会变）；
 * 这里列"你做完了哪几件事、还能领什么"（进度只增不减）。
 * 进度全部由 core 的 `getQuestInfo` 派生，本组件只做排版与派发领取命令。
 */
import { computed } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { WORLD_ACTIONS, getQuestInfo } from '@wendao/core';
import type { QuestView } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const quests = computed<QuestView[]>(() => (game.state ? getQuestInfo(game.state, CONTENT) : []));
const claimable = computed(() => quests.value.filter((row) => row.done && !row.claimed));
const active = computed(() => quests.value.filter((row) => !row.claimed));
const done = computed(() => quests.value.filter((row) => row.claimed));

function canAct(): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes('do_questclaim');
}

function claim(id: string): void {
  if (!canAct()) return;
  game.dispatch('world-action', { name: 'do_questclaim', args: [id] });
}

function kindLabel(kind: string, need: number): string {
  if (kind === 'realm') return `修至第 ${need} 境`;
  if (kind === 'kill') return `累计击杀 ${need}`;
  if (kind === 'trial') return `通关历练 ${need} 关`;
  if (kind === 'place') return `踏足 ${need} 州`;
  return `累积 ${need} 次`;
}
</script>

<template>
  <section class="quest-panel" aria-label="委托" data-testid="quest-panel">
    <header class="qp-head">
      <div>
        <span class="eyebrow">委托</span>
        <h3>案头之事</h3>
        <p class="note">进度只看你真正做过的事：境界、杀伐、历练与足迹。</p>
      </div>
      <span v-if="claimable.length" class="wd-badge gold" data-testid="quest-claimable">
        可领 {{ claimable.length }}
      </span>
    </header>

    <p v-if="!active.length" class="note qp-empty" data-testid="quest-empty">
      案上无事。修行久了，自会有人托付。
    </p>

    <ul v-else class="qp-list">
      <li
        v-for="quest in active"
        :key="quest.id"
        class="qp-card"
        :class="{ done: quest.done }"
        :data-testid="`quest-${quest.id}`"
      >
        <div class="qp-card-head">
          <b class="qp-name">{{ quest.name }}</b>
          <span class="qp-kind">{{ kindLabel(quest.kind, quest.need) }}</span>
          <span v-if="quest.giver" class="qp-giver">{{ quest.giver }}</span>
        </div>
        <p class="qp-desc">{{ quest.desc }}</p>
        <div
          class="qp-bar"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="quest.need"
          :aria-valuenow="quest.progress"
          :aria-label="`${quest.name} 进度`"
        >
          <i :style="{ '--qp-progress': quest.percent / 100 }"></i>
        </div>
        <div class="qp-foot">
          <span class="qp-progress" :data-testid="`quest-progress-${quest.id}`"
            >{{ quest.progress }} / {{ quest.need }}</span
          >
          <button
            class="btn sm"
            type="button"
            :data-testid="`quest-claim-${quest.id}`"
            :disabled="!quest.done || !canAct()"
            @click="claim(quest.id)"
          >
            {{ quest.done ? '领取' : '未竟' }}
          </button>
        </div>
      </li>
    </ul>

    <template v-if="done.length">
      <h4 class="qp-done-title">已了之事</h4>
      <ul class="qp-list qp-done">
        <li v-for="quest in done" :key="quest.id" class="qp-card claimed">
          <b class="qp-name">{{ quest.name }}</b>
          <p class="qp-desc">{{ quest.after }}</p>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.quest-panel {
  display: grid;
  gap: 12px;
}
.qp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.qp-head h3 {
  margin: 4px 0 0;
  font-size: var(--fs-card);
  color: var(--strong);
  letter-spacing: 2px;
}
.qp-list {
  display: grid;
  /* G1：auto-fill 340 上限，委托卡不再 674 宽。 */
  grid-template-columns: repeat(auto-fill, minmax(240px, 340px));
  justify-content: start;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.qp-card {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--paper2) 60%, transparent);
}
.qp-card.done {
  border-color: color-mix(in srgb, var(--gold) 45%, transparent);
}
.qp-card.claimed {
  opacity: 0.72;
}
.qp-card-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.qp-name {
  font-size: 13px;
  color: var(--strong);
}
.qp-kind {
  font-size: 11px;
  color: var(--muted);
  letter-spacing: 1px;
}
.qp-giver {
  margin-left: auto;
  font-size: 11px;
  color: var(--jade-deep);
}
.qp-desc {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.6;
}
.qp-bar {
  display: block;
  height: 4px;
  overflow: hidden;
  background: var(--edge-faint);
  border-radius: 999px;
}
.qp-bar i {
  display: block;
  width: calc(var(--qp-progress) * 100%);
  height: 100%;
  background: var(--jade-deep);
}
.qp-card.done .qp-bar i {
  background: var(--gold);
}
.qp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.qp-progress {
  font-size: 12px;
  color: var(--muted);
}
.qp-empty {
  margin: 0;
  padding: 12px;
  text-align: center;
}
.qp-done-title {
  margin: 8px 0 0;
  font-size: 12px;
  letter-spacing: 2px;
  color: var(--muted);
}
@media (max-width: 720px) {
  .qp-giver {
    margin-left: 0;
  }
}
/* S45/G1：多列化已并入 .qp-list 基础 auto-fill。 */
</style>
