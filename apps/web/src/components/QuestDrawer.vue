<script setup lang="ts">
/**
 * 案头之事收口条 + 委托详情抽屉（P1 据点视觉标杆）：
 * 主画布仅占单行摘要条，点击「委托详情」后以抽屉展开完整委托清单与领奖操作。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { getQuestInfo } from '@wendao/core';
import type { QuestView } from '@wendao/core';
import { useGame } from '../stores/game';
import QuestPanel from './QuestPanel.vue';

const game = useGame();
const open = ref(false);
const quests = computed<QuestView[]>(() => (game.state ? getQuestInfo(game.state, CONTENT) : []));
const claimable = computed(() => quests.value.filter((row) => row.done && !row.claimed));
const active = computed(() => quests.value.filter((row) => !row.claimed));
const leadQuest = computed(() => claimable.value[0] ?? active.value[0] ?? null);
</script>
<template>
  <section class="quest-strip" aria-label="案头之事摘要" data-testid="quest-summary-bar">
    <div class="qs-left">
      <span class="qs-tag">案头之事</span>
      <span v-if="claimable.length" class="wd-badge gold" data-testid="quest-strip-claimable">
        可领 {{ claimable.length }}
      </span>
      <span v-else-if="active.length" class="qs-count tnum">{{ active.length }} 项委托</span>
      <span v-if="leadQuest" class="qs-lead"> {{ leadQuest.name }} </span>
      <span v-else class="qs-empty">案上无事，静待机缘</span>
    </div>
    <button
      type="button"
      class="btn ghost sm qs-btn"
      data-testid="quest-drawer-open"
      @click="open = true"
    >
      委托详情
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        class="qd-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="委托详情"
        @click.self="open = false"
      >
        <div class="qd-sheet">
          <header class="qd-head">
            <div>
              <span class="eyebrow">案头文书</span>
              <h3>委托详情</h3>
            </div>
            <button type="button" class="btn ghost sm" @click="open = false">关闭</button>
          </header>
          <div class="qd-body"><QuestPanel /></div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
<style scoped>
.quest-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-top: 1px solid var(--edge-faint);
  background: color-mix(in srgb, var(--paper2) 64%, transparent);
}
.qs-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
}
.qs-tag {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--jade-deep);
  letter-spacing: 1px;
}
.qs-count {
  flex: none;
  font-size: 11.5px;
  color: var(--muted);
}
.qs-lead {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--strong);
}
.qs-empty {
  font-size: 12px;
  color: var(--muted);
}
.qs-btn {
  flex: none;
  min-height: 26px;
  padding: 2px 10px;
  font-size: 11.5px;
}
.qd-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  justify-content: flex-end;
  background: rgba(15, 22, 20, 0.45);
  backdrop-filter: blur(2px);
}
.qd-sheet {
  display: flex;
  flex-direction: column;
  width: min(520px, 94vw);
  height: 100%;
  background: var(--paper);
  border-left: 1px solid var(--edge);
  box-shadow: -8px 0 28px rgba(12, 18, 16, 0.22);
}
.qd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--edge-faint);
}
.qd-head h3 {
  margin: 2px 0 0;
  font-size: 16px;
}
.qd-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 14px 20px;
}
</style>
