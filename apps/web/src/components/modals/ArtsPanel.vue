<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildArtsModel } from '../modal-model';
import { runModalAction } from './useModalActions';
import PlanBArt from '../PlanBArt.vue';

type ArtTab = 'skills' | 'shentong';
const game = useGame();
const tab = ref<ArtTab>('skills');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const arts = computed(() => buildArtsModel(legacy.value));
const canAct = computed(() => game.phase === 'play');
const shown = computed(() => (tab.value === 'skills' ? arts.value.skills : arts.value.shentong));

function run(action: Parameters<typeof runModalAction>[0]): void {
  runModalAction(action);
}
</script>

<template>
  <section class="arts-modal modal-panel" aria-label="术法与神通">
    <div class="modal-status">
      <div>
        <p v-if="game.error" class="modal-message error" role="alert">{{ game.error }}</p>
        <p v-else-if="game.notice" class="modal-message success" role="status">{{ game.notice }}</p>
        <p class="muted">已学与已装皆由当前存档派生，装卸后立即生效。</p>
      </div>
    </div>

    <nav class="modal-tabs" aria-label="术法分类">
      <button
        type="button"
        :class="{ on: tab === 'skills' }"
        :aria-pressed="tab === 'skills'"
        @click="tab = 'skills'"
      >
        术法 {{ arts.skills.length }}
      </button>
      <button
        type="button"
        :class="{ on: tab === 'shentong' }"
        :aria-pressed="tab === 'shentong'"
        @click="tab = 'shentong'"
      >
        神通 {{ arts.shentong.length }}
      </button>
    </nav>

    <div v-if="shown.length" class="modal-action-list">
      <article v-for="art in shown" :key="`${tab}:${art.id}`" class="modal-action-row art-row">
        <div class="art-row-main">
          <div class="modal-card-title">
            <PlanBArt v-if="art.artKey" :art-key="art.artKey" :label="art.name" size="sm" />
            <b>{{ art.name }}</b>
            <span class="modal-tag">{{ art.level || '术法' }}</span>
            <span class="modal-tag" :class="{ 'tag-active': art.equipped }">{{
              art.equipped ? '已装' : '未装'
            }}</span>
          </div>
          <p v-if="art.description" class="modal-description">{{ art.description }}</p>
        </div>
        <button
          type="button"
          class="modal-button"
          :class="{ ghost: art.equipped }"
          :disabled="!canAct || !!art.action?.disabledReason"
          :title="art.action?.disabledReason"
          @click="run(art.action)"
        >
          {{ art.action?.disabledReason ?? art.action?.label ?? '暂不可用' }}
        </button>
      </article>
    </div>
    <p v-else class="modal-empty">此栏尚无已学内容。</p>
  </section>
</template>
