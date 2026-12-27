<script setup lang="ts">
/**
 * 斗法指令栏（Arch-1 · A3-1）：等待、快捷遁走、分组筛选与数字键直达。
 * `data-testid="combat-wait"` / `data-test="action-<id>"` 是 e2e 契约，改名会让黄金路径红。
 */
import { computed, ref } from 'vue';
import PlanBArt from '../../components/PlanBArt.vue';
import { useCombatContext } from './combat-context';
import { autoEngaged } from './auto-scheduler';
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
  dynamicActions,
  auto,
} = useCombatContext();

const activeGroup = ref<'all' | ActionGroupId>('all');
const fleeAction = computed(() => dynamicActions.value.find((item) => item.sub === 'flee') ?? null);
const visibleGroups = computed(() =>
  activeGroup.value === 'all'
    ? actionGroups.value
    : actionGroups.value.filter((group) => group.id === activeGroup.value),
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
        <button
          class="wait-action"
          type="button"
          :disabled="phase === 'settle'"
          data-testid="combat-wait"
          data-combat-action="wait"
          :title="
            autoEngaged(auto.state)
              ? '自动激活中：点击 = 停止自动并主动等待一拍（空格只暂停/继续）'
              : '等待至下一事件：敌方行动或恢复完成'
          "
          @click="wait"
        >
          <span><b>等待至下一事件</b><small>推至敌方出手或恢复就绪</small></span>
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
                :data-testid="`action-${action.id}`"
                data-combat-action="action"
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
