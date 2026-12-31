<script setup lang="ts">
/**
 * 斗法指令栏（Arch-1 · A3-1 / 大改版 B3–B5）：
 * - 托管控制条：手动 / 半自动 / 全自动、稳守 / 抢攻、1× / 2× / 4×、暂停与单步接管。
 * - `data-testid="combat-wait"` / `data-test="action-<id>"` 是 e2e 契约，完整保留。
 */
import { computed, ref } from 'vue';
import PlanBArt from '../../components/PlanBArt.vue';
import { useCombatContext } from './combat-context';
import type { ActionGroupId } from './useCombatModel';

const {
  isPractice,
  exitPractice,
  actionStateText,
  canAct,
  phase,
  wait,
  actionGroups,
  actionKey,
  actionHint,
  actionTag,
  act,
  actByRef,
  dynamicActions,
  autoMode,
  autoPreset,
  autoSpeed,
  autoRunning,
  autoSkipForcedWait,
  autoLastReason,
  autoPauseInfo,
  startAuto,
  pauseAuto,
  stepAutoOnce,
  setAutoMode,
  setAutoPreset,
  setAutoSpeed,
  resumeFromPause,
} = useCombatContext();

const activeGroup = ref<'all' | ActionGroupId>('all');
const fleeAction = computed(() => dynamicActions.value.find((item) => item.sub === 'flee') ?? null);
const visibleGroups = computed(() =>
  activeGroup.value === 'all'
    ? actionGroups.value
    : actionGroups.value.filter((group) => group.id === activeGroup.value),
);
const showPauseBanner = computed(
  () => autoPauseInfo.value !== null && autoPauseInfo.value.pauseCode !== 'manual',
);
</script>

<template>
  <aside class="combat-command-rail" aria-label="战斗指挥">
    <section class="panel combat-side rail-actions" aria-label="战斗行动">
      <div class="panel-head rail-head">
        <div class="rail-head__left">
          <h2>行动</h2>
          <span class="action-state" :class="{ 'is-ready': canAct }">{{ actionStateText }}</span>
        </div>
        <button
          v-if="isPractice"
          type="button"
          class="rail-flee-btn is-practice"
          data-testid="combat-exit-practice"
          title="立即结束演武并复原气血、灵力、丹符、人情与寿元（快捷键 Esc）"
          @click="exitPractice"
        >
          退出演武 <kbd>Esc</kbd>
        </button>
        <button
          v-else-if="fleeAction"
          type="button"
          class="rail-flee-btn"
          :disabled="!canAct || !fleeAction.ready"
          :title="`${actionHint(fleeAction)}（按成功概率脱战，快捷键 6）`"
          @click="act(fleeAction)"
        >
          遁走 <kbd>6</kbd>
        </button>
      </div>

      <div class="panel-body rail-body">
        <div class="auto-bar" data-testid="combat-auto-bar">
          <div class="auto-modes" role="group" aria-label="斗法模式">
            <button
              type="button"
              class="auto-chip"
              :class="{ on: autoMode === 'manual' }"
              data-testid="auto-mode-manual"
              @click="setAutoMode('manual')"
            >
              手动
            </button>
            <button
              type="button"
              class="auto-chip"
              :class="{ on: autoMode === 'semi' }"
              data-testid="auto-mode-semi"
              @click="setAutoMode('semi')"
            >
              半自动
            </button>
            <button
              type="button"
              class="auto-chip"
              :class="{ on: autoMode === 'auto' }"
              data-testid="auto-mode-auto"
              @click="setAutoMode('auto')"
            >
              全自动
            </button>
          </div>

          <div v-if="autoMode !== 'manual'" class="auto-controls">
            <div class="auto-presets" role="group" aria-label="打法">
              <button
                type="button"
                class="auto-chip sm"
                :class="{ on: autoPreset === 'steady' }"
                data-testid="auto-preset-steady"
                @click="setAutoPreset('steady')"
              >
                稳守
              </button>
              <button
                type="button"
                class="auto-chip sm"
                :class="{ on: autoPreset === 'rush' }"
                data-testid="auto-preset-rush"
                @click="setAutoPreset('rush')"
              >
                抢攻
              </button>
            </div>
            <div class="auto-speeds" role="group" aria-label="速度">
              <button
                v-for="spd in [1, 2, 4] as const"
                :key="spd"
                type="button"
                class="auto-chip sm"
                :class="{ on: autoSpeed === spd }"
                :data-testid="`auto-speed-${spd}`"
                @click="setAutoSpeed(spd)"
              >
                {{ spd }}×
              </button>
            </div>
            <div class="auto-btns">
              <button
                v-if="autoRunning"
                type="button"
                class="auto-primary is-stop"
                data-testid="auto-pause"
                @click="pauseAuto"
              >
                暂停
              </button>
              <button
                v-else
                type="button"
                class="auto-primary"
                :disabled="phase === 'settle'"
                data-testid="auto-start"
                @click="startAuto()"
              >
                开始托管
              </button>
              <button
                type="button"
                class="auto-chip sm"
                :disabled="phase === 'settle'"
                data-testid="auto-step"
                @click="stepAutoOnce"
              >
                单步
              </button>
            </div>
          </div>

          <label v-else class="auto-skip-toggle">
            <input
              v-model="autoSkipForcedWait"
              type="checkbox"
              data-testid="auto-skip-forced-wait"
            />
            <span>自动推进恢复与敌方结算等待</span>
          </label>

          <p v-if="autoLastReason && !showPauseBanner" class="auto-reason" data-testid="auto-reason">
            {{ autoLastReason }}
          </p>
        </div>

        <div v-if="showPauseBanner && autoPauseInfo" class="auto-pause-box" data-testid="auto-pause-box">
          <p class="auto-pause-text">
            <strong>托管已停</strong> · {{ autoPauseInfo.reason }}
          </p>
          <div v-if="autoPauseInfo.recommendations?.length" class="auto-rec-list">
            <button
              v-for="rec in autoPauseInfo.recommendations"
              :key="rec.id"
              type="button"
              class="auto-rec-btn"
              :data-testid="`auto-rec-${rec.id}`"
              @click="actByRef(rec.sub, rec.arg)"
            >
              <b>{{ rec.label }}</b>
              <small v-if="rec.note">{{ rec.note }}</small>
            </button>
          </div>
          <div class="auto-pause-foot">
            <button
              type="button"
              class="auto-primary sm"
              data-testid="auto-resume"
              @click="resumeFromPause"
            >
              继续托管
            </button>
            <button
              type="button"
              class="auto-chip sm"
              data-testid="auto-takeover"
              @click="setAutoMode('manual')"
            >
              保持手动
            </button>
          </div>
        </div>

        <button
          class="wait-action"
          type="button"
          :disabled="phase === 'settle'"
          data-testid="combat-wait"
          title="敌方行动或恢复完成"
          @click="wait"
        >
          <span><b>{{ autoRunning ? '暂停托管' : '等待至下一事件' }}</b><small>{{ autoRunning ? 'Space 只暂停，不发等待' : '推至敌方出手或恢复就绪' }}</small></span>
          <kbd>Space</kbd>
        </button>

        <nav v-if="actionGroups.length > 1" class="rail-tabs" aria-label="行动分类">
          <button
            type="button"
            class="rail-tab"
            :class="{ on: activeGroup === 'all' }"
            :aria-pressed="activeGroup === 'all'"
            @click="activeGroup = 'all'"
          >
            全部
          </button>
          <button
            v-for="group in actionGroups"
            :key="group.id"
            type="button"
            class="rail-tab"
            :class="{ on: activeGroup === group.id }"
            :aria-pressed="activeGroup === group.id"
            @click="activeGroup = group.id"
          >
            {{ group.label }}
          </button>
        </nav>

        <div class="rail-scroll">
          <section v-for="group in visibleGroups" :key="group.id" class="combat-gear action-group">
            <h3>{{ group.label }}</h3>
            <div class="action-list dynamic-action-list">
              <button
                v-for="action in group.items"
                :key="action.id"
                type="button"
                class="combat-action"
                :class="{
                  'has-art': !!action.artKey,
                  'is-blocked': !action.ready,
                  'is-escape': action.sub === 'flee' || action.sub === 'talk',
                  'is-combo-next': actionTag(action)?.tone === 'combo',
                  'is-counter-rec': actionTag(action)?.tone === 'counter',
                }"
                :data-test="`action-${action.id}`"
                :disabled="!canAct || !action.ready"
                :title="actionHint(action)"
                @click="act(action)"
              >
                <span v-if="actionKey(action.sub)" class="key">{{ actionKey(action.sub) }}</span>
                <PlanBArt
                  v-if="action.artKey"
                  :art-key="action.artKey"
                  :label="action.label"
                  size="sm"
                />
                <span class="combat-action__title">
                  <b>{{ action.label }}</b>
                  <em
                    v-if="actionTag(action)"
                    class="action-tactic-badge"
                    :class="`is-${actionTag(action)?.tone}`"
                  >
                    {{ actionTag(action)?.text }}
                  </em>
                </span>
                <small>{{ actionHint(action) }}</small>
              </button>
            </div>
          </section>
          <p v-if="!dynamicActions.length" class="empty">正在推演本局可用行动……</p>
        </div>
      </div>
    </section>
  </aside>
</template>

<style scoped>
.auto-bar {
  display: grid;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 85%, transparent);
}
.auto-modes,
.auto-controls,
.auto-presets,
.auto-speeds,
.auto-btns,
.auto-pause-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.auto-controls {
  justify-content: space-between;
}
.auto-chip {
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  padding: 2px 9px;
  background: var(--paper);
  color: var(--muted);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.auto-chip.sm {
  padding: 2px 7px;
  font-size: 11px;
}
.auto-chip.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 14%, var(--paper));
  color: var(--jade-deep);
  font-weight: 600;
}
.auto-primary {
  border: 1px solid var(--jade-deep);
  border-radius: 999px;
  padding: 2px 10px;
  background: var(--jade-deep);
  color: #fff;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.auto-primary.is-stop {
  border-color: var(--cinnabar);
  background: var(--cinnabar);
}
.auto-primary.sm {
  padding: 2px 9px;
  font-size: 11px;
}
.auto-skip-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--muted);
  cursor: pointer;
}
.auto-reason {
  margin: 0;
  font-size: 11px;
  color: var(--muted);
  line-height: 1.4;
}
.auto-pause-box {
  display: grid;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--gold) 55%, var(--edge));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 12%, var(--paper));
}
.auto-pause-text {
  margin: 0;
  font-size: 12px;
  color: var(--ink);
  line-height: 1.45;
}
.auto-rec-list {
  display: grid;
  gap: 4px;
}
.auto-rec-btn {
  display: grid;
  gap: 1px;
  padding: 5px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.auto-rec-btn b {
  font-size: 12px;
  color: var(--jade-deep);
}
.auto-rec-btn small {
  font-size: 11px;
  color: var(--muted);
}
</style>
