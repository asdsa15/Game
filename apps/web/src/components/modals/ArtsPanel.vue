<script setup lang="ts">
import { computed, ref } from 'vue';
import { toLegacyView } from '@wendao/core';
import { useGame } from '../../stores/game';
import { buildArtsModel } from '../modal-model';
import { runModalAction } from './useModalActions';
import PlanBArt from '../PlanBArt.vue';
import ItemIcon from '../ItemIcon.vue';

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

    <nav class="wd-chips modal-tabs" aria-label="术法分类">
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'skills' }"
        :aria-pressed="tab === 'skills'"
        @click="tab = 'skills'"
      >
        术法 {{ arts.skills.length }}
      </button>
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'shentong' }"
        :aria-pressed="tab === 'shentong'"
        @click="tab = 'shentong'"
      >
        神通 {{ arts.shentong.length }}
      </button>
    </nav>

    <section class="wd-section arts-section">
      <header class="wd-section-head">
        <div class="wd-section-heading">
          <h2>{{ tab === 'skills' ? '术法' : '神通' }}</h2>
          <span class="wd-section-hint">已学 {{ shown.length }} 门</span>
        </div>
        <div class="wd-section-head-right">
          <span class="wd-badge ink">{{ shown.length }} 项</span>
        </div>
      </header>
      <div class="wd-section-body">
        <div v-if="shown.length" class="wd-itemgrid">
          <article v-for="art in shown" :key="`${tab}:${art.id}`" class="wd-item art-item art-row">
            <div class="wd-item-art">
              <PlanBArt v-if="art.artKey" :art-key="art.artKey" :label="art.name" size="sm" />
              <ItemIcon v-else :id="art.id" table="SKILLS" :mark="art.name.slice(0, 1)" />
            </div>
            <div class="wd-item-copy">
              <div class="art-item-heading">
                <b class="wd-item-name">{{ art.name }}</b>
                <span :class="tab === 'skills' ? 'wd-badge jade' : 'wd-badge gold'">
                  {{ tab === 'skills' ? '术法' : '神通' }}
                </span>
              </div>
              <p v-if="art.description" class="wd-item-sub">{{ art.description }}</p>
              <p v-else class="wd-item-sub">暂无说明</p>
              <div class="wd-item-badges">
                <span class="wd-badge ink">{{
                  art.level || (tab === 'skills' ? '术法' : '神通')
                }}</span>
                <span :class="art.equipped ? 'wd-badge jade' : 'wd-badge ink'">
                  {{ art.equipped ? '已装' : '未装' }}
                </span>
              </div>
              <button
                type="button"
                class="btn ghost sm art-item-action"
                :disabled="!canAct || !!art.action?.disabledReason"
                :title="art.action?.disabledReason"
                @click="run(art.action)"
              >
                {{ art.action?.disabledReason ?? art.action?.label ?? '暂不可用' }}
              </button>
            </div>
          </article>
        </div>
        <p v-else class="empty">此栏尚无已学内容。</p>
      </div>
    </section>
  </section>
</template>

<style scoped>
.arts-section {
  margin-top: 0;
}
.art-item {
  align-items: start;
}
.art-item-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.art-item-action {
  width: 100%;
  margin-top: 6px;
}
@media (max-width: 680px) {
  .art-item-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
