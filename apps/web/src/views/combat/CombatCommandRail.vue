<script setup lang="ts">
/**
 * 斗法指令栏（Arch-1 · A3-1）：等待、行动分组与数字键直达。
 * `data-testid="combat-wait"` / `data-test="action-<id>"` 是 e2e 契约，改名会让黄金路径红。
 */
import PlanBArt from '../../components/PlanBArt.vue';
import { useCombatContext } from './combat-context';

const {
  actionStateText,
  canAct,
  phase,
  wait,
  actionGroups,
  actionKey,
  actionHint,
  act,
  dynamicActions,
} = useCombatContext();
</script>

<template>
  <aside class="combat-command-rail" aria-label="战斗指挥">
    <section class="panel combat-side action-card rail-actions" aria-label="战斗行动">
      <div class="panel-head">
        <h2>行动</h2>
        <span class="action-state" :class="{ 'is-ready': canAct }">{{ actionStateText }}</span>
      </div>
      <div class="panel-body">
        <p class="key-hint">数字键 1–6 直达 · Space 等待</p>
        <button
          class="wait-action"
          :disabled="phase === 'settle'"
          data-testid="combat-wait"
          @click="wait"
        >
          <b>等待至下一事件</b><small>敌方行动或恢复完成</small>
        </button>
        <section v-for="group in actionGroups" :key="group.id" class="combat-gear action-group">
          <h3>{{ group.label }}</h3>
          <div class="action-list dynamic-action-list">
            <button
              v-for="action in group.items"
              :key="action.id"
              class="combat-action"
              :class="{ 'has-key': !!actionKey(action.sub), 'has-art': !!action.artKey }"
              :data-test="`action-${action.id}`"
              :disabled="!canAct || !action.ready"
              @click="act(action)"
            >
              <span v-if="actionKey(action.sub)" class="key">{{ actionKey(action.sub) }}</span>
              <PlanBArt
                v-if="action.artKey"
                :art-key="action.artKey"
                :label="action.label"
                size="sm"
              />
              <b>{{ action.label }}</b><small>{{ actionHint(action) }}</small>
            </button>
          </div>
        </section>
        <p v-if="!dynamicActions.length" class="empty">正在推演本局可用行动……</p>
      </div>
    </section>
  </aside>
</template>
