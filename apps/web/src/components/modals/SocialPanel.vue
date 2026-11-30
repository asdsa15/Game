<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent } from '@wendao/content';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildSocialModel } from '../modal-model';
import { npcArtKey } from '../../plan-b-art';
import PlanBArt from '../PlanBArt.vue';
import { runModalAction } from './useModalActions';

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const model = computed(() => buildSocialModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const activeNpcs = computed(() => model.value.npcs.filter((npc) => npc.met && npc.alive));
const npcArt = computed(
  () =>
    new Map(
      (Array.isArray(runtimeContent.NPC_POOL) ? runtimeContent.NPC_POOL : []).map((row) => {
        const npc = row as { id?: unknown; art?: unknown };
        return [String(npc.id ?? ''), typeof npc.art === 'string' ? npc.art : null];
      }),
    ),
);

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="social-modal modal-panel" aria-label="人情关系">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">故人、牵绊与未了之事，皆从当前存档派生。</p>
      </div>
      <button
        type="button"
        class="modal-button"
        :disabled="!canAct || !model.meetAction"
        @click="run(model.meetAction)"
      >
        {{ model.meetAction?.label ?? '暂不可用' }}
      </button>
    </div>

    <section class="modal-section">
      <div class="modal-section-head">
        <h3>故人</h3>
        <span class="muted">相识 {{ activeNpcs.length }} 人</span>
      </div>
      <div v-if="activeNpcs.length" class="modal-card-grid">
        <article v-for="npc in activeNpcs" :key="npc.id" class="modal-card npc-card">
          <div class="modal-card-title npc-card-title">
            <PlanBArt :art-key="npcArt.get(npc.id) ?? npcArtKey(npc.id)" :label="npc.name" />
            <b>{{ npc.name }}</b>
            <span class="modal-tag">好感 {{ npc.favor }}</span>
          </div>
          <p v-if="npc.role" class="modal-description">{{ npc.role }}</p>
          <div v-if="npc.asks.length" class="npc-asks">
            <p class="modal-eyebrow">问心</p>
            <button
              v-for="ask in npc.asks"
              :key="ask.index"
              type="button"
              class="modal-text-button"
              :disabled="!canAct || !!ask.action?.disabledReason"
              :title="ask.reply"
              @click="run(ask.action)"
            >
              {{ ask.label }} <span>好感 +{{ ask.favor }}</span>
            </button>
          </div>
          <p v-else class="modal-description muted">暂无可问之事。</p>
        </article>
      </div>
      <p v-else class="modal-empty">尚无相识之人，可外出结识。</p>
    </section>

    <section class="modal-section">
      <div class="modal-section-head">
        <h3>待办</h3>
        <span class="muted">{{ model.todos.length }} 件</span>
      </div>
      <div v-if="model.todos.length" class="modal-action-list">
        <article v-for="todo in model.todos" :key="todo.id" class="modal-card todo-card">
          <div>
            <b>{{ todo.title }}</b>
            <p class="modal-description">{{ todo.description }}</p>
          </div>
          <div class="modal-inline-actions">
            <button
              v-for="(action, index) in todo.actions"
              :key="`${todo.id}:${index}`"
              type="button"
              class="modal-button"
              :disabled="!canAct || !!action.disabledReason"
              :title="action.disabledReason"
              @click="run(action)"
            >
              {{ action.disabledReason ?? action.label }}
            </button>
          </div>
        </article>
      </div>
      <p v-else class="modal-empty">暂无未了之事。</p>
    </section>

    <section class="modal-section">
      <h3>钩子</h3>
      <div v-if="model.hooks.length" class="modal-action-list">
        <article
          v-for="hook in model.hooks"
          :key="hook.id"
          class="modal-card hook-card"
          :class="{ done: hook.done }"
        >
          <div class="modal-card-title">
            <b>{{ hook.from }}</b>
            <span class="modal-tag">{{ hook.done ? '已了' : hook.due }}</span>
          </div>
          <p v-if="hook.given" class="modal-description">曾赠：{{ hook.given }}</p>
          <p v-if="hook.hint" class="modal-description muted">{{ hook.hint }}</p>
        </article>
      </div>
      <p v-else class="modal-empty">眼下没有未了的钩子。</p>
    </section>
  </section>
</template>

<style scoped>
.npc-card-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
