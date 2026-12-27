<script setup lang="ts">
/**
 * 自动斗法条：策略（稳守/抢攻）+ 模式（手动/半自动/全自动）+ 暂停/单步/接管/倍速 + 下一步与停机原因。
 * 只读 `auto.state` / `auto.view`，所有决策来自 core `combatPolicyView`。
 */
import { computed } from 'vue';
import type { CombatPolicyId } from '@wendao/core';
import { useCombatContext } from './combat-context';
import {
  AUTO_MAX_STEPS,
  autoEngaged,
  autoStopPolicyText,
  handoverGuide,
  policyCardLines,
  policyName,
} from './auto-scheduler';

const { auto } = useCombatContext();
const st = auto.state;
const view = auto.view;
const policies: CombatPolicyId[] = ['steady', 'rush'];

const engaged = computed(() => autoEngaged(st));
const running = computed(() => st.phase === 'running' || st.phase === 'waiting');
const active = computed(() => st.mode !== 'manual' && (running.value || st.phase === 'paused'));
// 只在「自动停手交还、仍可出手、未结算」时出现；停手不是战败，下一步由玩家决定。
const guide = computed(() => handoverGuide(view.value, st));
const canStep = computed(
  () => st.mode !== 'manual' && st.policy !== null && active.value && !st.preview,
);
const stateText = computed(() => {
  if (st.phase === 'running') return '运行中';
  if (st.phase === 'waiting') return '已排程，待发出下一条';
  if (st.phase === 'paused') return st.preview ? '预览中（已暂停）' : '已暂停';
  if (st.phase === 'stopped') return '已停手';
  if (st.phase === 'finished') return '已结束';
  return '未启动';
});
const nowText = computed(() => {
  if (st.phase === 'waiting' && st.nextAction) return `已排程：${st.nextAction}`;
  if (running.value) return st.lastAction ? `刚发出：${st.lastAction}` : st.reason;
  if (st.phase === 'paused')
    return st.preview ? `预览「${st.preview.label}」中，尚未出招` : '已暂停，没有待发出的命令';
  if (st.lastAction && (st.phase === 'stopped' || st.phase === 'finished'))
    return `最后一条：${st.lastAction}`;
  return st.reason || '选择策略与模式后开始；默认手动';
});
const nextText = computed(() => {
  if (running.value) return st.nextAction || '正在按最新战况重新评估…';
  if (st.phase === 'paused')
    return st.preview ? '无（确认或继续原策后才会再规划）' : '无（已暂停；继续/单步才会再发一条）';
  if (st.phase === 'idle')
    return st.policy ? '点「半自动」或「全自动」后才会规划' : '先选「稳守」或「抢攻」';
  if (guide.value) return '已停手、胜负未分：可亲自出手、主动等待，或换策略再自动（见下方提示）';
  return '无（自动已停，接下来由你出手）';
});
const previewAction = computed(() => {
  if (!st.preview || !view.value) return null;
  return view.value.actions.find((item) => item.id === st.preview?.actionId) ?? null;
});
</script>

<template>
  <section
    class="panel combat-policy-bar"
    data-testid="combat-policy-bar"
    :data-mode="st.mode"
    :data-policy="st.policy ?? ''"
    :data-auto-state="st.phase"
    :data-armed="engaged ? 'true' : 'false'"
  >
    <div class="cpb-row cpb-row--top">
      <span class="cpb-title">自动斗法</span>
      <div class="cpb-group" role="group" aria-label="选择策略">
        <button
          v-for="id in policies"
          :key="id"
          type="button"
          class="cpb-btn cpb-policy"
          :class="{ on: st.policy === id }"
          :aria-pressed="st.policy === id"
          :data-testid="`combat-policy-${id}`"
          @click="auto.setPolicy(id)"
        >
          {{ id === 'steady' ? '稳守' : '抢攻' }}
        </button>
      </div>
      <div class="cpb-group" role="group" aria-label="选择模式">
        <button
          type="button"
          class="cpb-btn"
          :class="{ on: st.mode === 'manual' }"
          :aria-pressed="st.mode === 'manual'"
          data-testid="combat-mode-manual"
          @click="auto.setMode('manual')"
        >
          手动
        </button>
        <button
          type="button"
          class="cpb-btn"
          :class="{ on: st.mode === 'semi' && engaged }"
          :aria-pressed="st.mode === 'semi' && engaged"
          data-testid="combat-mode-semi"
          @click="auto.setMode('semi')"
        >
          半自动·关键时接手
        </button>
        <button
          type="button"
          class="cpb-btn"
          :class="{ on: st.mode === 'full' && engaged }"
          :aria-pressed="st.mode === 'full' && engaged"
          data-testid="combat-mode-full"
          @click="auto.setMode('full')"
        >
          全自动·按此策打完
        </button>
      </div>
    </div>

    <div class="cpb-row cpb-row--controls">
      <button
        type="button"
        class="cpb-btn"
        data-testid="combat-auto-pause"
        :disabled="!(running || st.phase === 'paused')"
        @click="auto.togglePause()"
      >
        {{ running ? '暂停' : '继续' }}
      </button>
      <button
        type="button"
        class="cpb-btn"
        data-testid="combat-auto-step"
        :disabled="!canStep"
        title="只发一条命令（动作或等待），发完仍暂停"
        @click="auto.stepOnce()"
      >
        单步 1 条
      </button>
      <button
        type="button"
        class="cpb-btn cpb-btn--warn"
        data-testid="combat-auto-takeover"
        :disabled="!engaged"
        @click="auto.takeover()"
      >
        接管
      </button>
      <span class="cpb-speed" role="group" aria-label="播放倍速（只改等待，不改规则）">
        <button
          v-for="speed in [1, 2, 4] as const"
          :key="speed"
          type="button"
          class="cpb-btn cpb-btn--speed"
          :class="{ on: st.speed === speed }"
          :aria-pressed="st.speed === speed"
          :data-testid="`combat-speed-${speed}`"
          @click="auto.setSpeed(speed)"
        >
          {{ speed }}x
        </button>
      </span>
      <span
        class="cpb-steps"
        data-testid="combat-auto-steps"
        :data-count="st.steps"
        :data-max="AUTO_MAX_STEPS"
      >
        已发 {{ st.steps }} / {{ st.maxSteps }} 条
      </span>
    </div>

    <div class="cpb-status" aria-live="polite">
      <p class="cpb-line cpb-line--now">
        <b data-testid="combat-auto-status" :data-state="st.phase">{{ stateText }}</b>
        <span data-testid="combat-auto-now">{{ nowText }}</span>
      </p>
      <p class="cpb-line">
        <span class="cpb-tag">下一步</span>
        <span data-testid="combat-auto-next">{{ nextText }}</span>
      </p>
      <p class="cpb-line">
        <span class="cpb-tag">为何停/何时停</span>
        <span data-testid="combat-auto-reason" :data-code="st.code">{{
          st.reason || auto.stopPolicyText()
        }}</span>
      </p>
      <p class="cpb-line cpb-line--muted">
        <span data-testid="combat-auto-policy">{{ policyName(st.policy) }}</span>
        <span>· {{ auto.stopPolicyText() }}</span>
      </p>
    </div>

    <div
      v-if="st.policy && !engaged && !st.preview"
      class="cpb-card"
      data-testid="combat-policy-card"
    >
      <div :data-testid="`combat-policy-card-${st.policy}`">
        <b>{{ policyName(st.policy) }}的边界</b>
        <ul>
          <li v-for="line in policyCardLines(st.policy)" :key="line">{{ line }}</li>
        </ul>
        <small
          >全自动仅本次战斗授权：单次最多 {{ AUTO_MAX_STEPS }} 条命令、超过 6
          分钟、切后台/换档/卸载/保存失败/遇到血线或重击时立即停，不续跑。</small
        >
      </div>
    </div>

    <div v-if="st.preview" class="cpb-preview" data-testid="combat-preview">
      <p class="cpb-line">
        <span class="cpb-tag">预览</span>
        <b>「{{ st.preview.label }}」</b>
        <template v-if="previewAction">
          <span>
            落点第 {{ previewAction.endsAt }} 拍，第 {{ previewAction.nextInputAt }} 拍可再出手；{{
              previewAction.mpCost > 0
                ? `耗灵 ${previewAction.mpCost}（余 ${previewAction.mpAfter}）`
                : '不耗灵力'
            }}；{{ previewAction.riskyHp ? '⚠ 会触发法器反噬（额外损血）' : '无额外代价' }}
          </span>
        </template>
        <span v-else>此刻已不合法，确认也不会出招</span>
      </p>
      <div class="cpb-row">
        <button
          type="button"
          class="cpb-btn cpb-btn--primary"
          data-testid="combat-preview-confirm"
          :disabled="!previewAction"
          @click="auto.confirmPreview()"
        >
          确认出招
        </button>
        <button
          type="button"
          class="cpb-btn"
          data-testid="combat-preview-resume"
          @click="auto.resumeFromPreview()"
        >
          继续原策
        </button>
        <button
          type="button"
          class="cpb-btn"
          data-testid="combat-preview-cancel"
          @click="auto.cancelPreview()"
        >
          保持暂停
        </button>
      </div>
    </div>

    <div
      v-if="guide"
      class="cpb-card cpb-card--handover"
      data-testid="combat-handover-guide"
      :data-code="st.code"
      role="note"
    >
      <b data-testid="combat-handover-title">{{ guide.title }}</b>
      <p class="cpb-line" data-testid="combat-handover-reason">为何停：{{ guide.reason }}</p>
      <ul data-testid="combat-handover-options">
        <li v-for="line in guide.options" :key="line">{{ line }}</li>
      </ul>
    </div>
  </section>
</template>
